import { ActionError, type ExecResult } from "./errors";
import type { Policy } from "./policy";
import { validateArgs } from "./primitives";
import type { Registry } from "./registry";
import { readAvailability, resolveApproval, resolveKind } from "./types";

/**
 * 单个动作的执行流水线（7 步），**永不抛异常**，一律返回结构化结果。
 *
 *  1 查绑定 → 2 解析参数 → 3 权限决策（fail-closed）→ 4 参数校验
 *  → 5 元素可用性 → 6 执行原语 → 7 观察（刷新世界）
 *
 * 从 `runtime.ts` 抽出来，让循环（runtime 的简单版 / `@pageelf/agent` 的生产版）
 * 各自只负责「怎么编排」，不重复实现「怎么执行」。
 */
export interface ExecutorOptions {
  registry: Registry;
  policy: Policy;
  /** 动作执行后的观察窗口：等路由跳转、等异步渲染、等动画收敛 */
  observe?: (id: string, args: Record<string, unknown>) => void | Promise<void>;
}

export interface Executor {
  execute(id: string, argsJson?: string): Promise<ExecResult>;
}

export function createExecutor(options: ExecutorOptions): Executor {
  const { registry, policy, observe } = options;

  async function execute(id: string, argsJson?: string): Promise<ExecResult> {
    // 1. 查找绑定
    const binding = registry.get(id);
    if (!binding) return new ActionError("ACTION_NOT_FOUND", `未知动作: ${id}`).toResult();

    // 2. 解析参数（模型输出，容错）
    let args: Record<string, unknown>;
    try {
      args = argsJson ? (JSON.parse(argsJson) as Record<string, unknown>) : {};
    } catch {
      return new ActionError("INVALID_ARGS", `参数不是合法 JSON: ${argsJson}`).toResult();
    }

    const { primitive, description } = binding.descriptor;
    const kind = resolveKind(primitive, binding.descriptor.kind);
    // 要不要问人：由「声明里的 confirm + 风险等级」解析而来，policy 只认这个字段
    const approval = resolveApproval(kind, binding.descriptor.confirm, registry.defaultApproval);

    // 3. 权限决策（fail-closed）
    try {
      await policy.check({ id, kind, approval, description, args });
    } catch (error) {
      if (error instanceof ActionError) return error.toResult();
      throw error;
    }

    // 4. 参数校验
    try {
      validateArgs(primitive, args);
    } catch (error) {
      if (error instanceof ActionError) return error.toResult();
      throw error;
    }

    // 5. 元素可用性检查
    const availability = readAvailability(binding.isAvailable());
    if (!availability.available) {
      // 原因要原样带出来：模型只有「动作清单」一个世界观，
      // 光说「不可用」它只会换个法子乱试；说了原因，它才知道先去做哪一步。
      const reason = availability.reason ? `，原因：${availability.reason}` : "";
      return new ActionError("ACTION_UNAVAILABLE", `元素当前不可用: ${id}${reason}`).toResult();
    }

    // 6-7. 执行原语 + 观察
    try {
      await binding.run(args);
      await observe?.(id, args);
      const fidelity = binding.descriptor.fidelity ?? "high";
      if (fidelity === "low") {
        return { result: { ok: true, fidelity, warning: "仅 DOM 模拟，效果未验证" } };
      }
      // auto：框架自动定位了目标，大概率对，所以不告警——但如实回报保真度
      if (fidelity === "auto") return { result: { ok: true, fidelity } };
      return { result: { ok: true } };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return new ActionError("EXECUTION_FAILED", `动作 ${id} 执行失败: ${message}`).toResult();
    }
  }

  return { execute };
}
