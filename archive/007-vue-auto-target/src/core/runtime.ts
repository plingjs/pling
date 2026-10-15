import { ActionError, type ExecResult } from "./errors";
import type { Llm, LlmMessage } from "./llm";
import type { Policy } from "./policy";
import { validateArgs } from "./primitives";
import type { Registry, Snapshot } from "./registry";
import { resolveKind } from "./types";

export const DEFAULT_MAX_TURNS = 10;
export const DEFAULT_LOOP_THRESHOLD = 3;
export const DEFAULT_ERROR_BUDGET = 4;

const DEFAULT_SYSTEM_PROMPT =
  "你是页面操作助手。只能用已声明的动作来操作用户界面；" +
  "先理解当前页面能做什么，再决定调用哪个动作。不要臆造不存在的动作。";

export interface RuntimeEvent {
  type: "model" | "action" | "final";
  id?: string;
  args?: Record<string, unknown>;
  result?: ExecResult;
}

export interface RuntimeOptions {
  registry: Registry;
  policy: Policy;
  llm: Llm;
  systemPrompt?: string;
  /** 观察：动作执行后刷新世界（如路由跳转后等待） */
  observe?: (id: string, args: Record<string, unknown>) => void | Promise<void>;
  maxTurns?: number;
  loopThreshold?: number;
  errorBudget?: number;
  onEvent?: (event: RuntimeEvent) => void;
}

export interface Runtime {
  /** 执行单个动作（§6 流水线），永不抛异常，返回结构化结果 */
  execute(id: string, argsJson?: string): Promise<ExecResult>;
  /** tool-calling 循环，直到模型给出最终回答 */
  run(userInput: string): Promise<string>;
  snapshot(): Snapshot;
}

export function createRuntime(options: RuntimeOptions): Runtime {
  const {
    registry,
    policy,
    llm,
    systemPrompt = DEFAULT_SYSTEM_PROMPT,
    observe,
    maxTurns = DEFAULT_MAX_TURNS,
    loopThreshold = DEFAULT_LOOP_THRESHOLD,
    errorBudget = DEFAULT_ERROR_BUDGET,
    onEvent,
  } = options;

  function renderContext(): string {
    const snapshot = registry.snapshot();
    const list = snapshot.actions.length
      ? snapshot.actions
          .map((a) => `- ${a.id}（${a.primitive}/${a.kind}）${a.description}`)
          .join("\n")
      : "（当前页面没有已声明的动作）";

    // 区域裁剪后，模型必须知道「还有内容没展示」以及「怎么把它找出来」
    const clipped = snapshot.scopes.filter((scope) => scope.hasMore);
    const regions = clipped.length
      ? clipped
          .map((scope) => {
            const explore = scope.explore.length ? `可调 ${scope.explore.join(" / ")}` : "暂无可用的探索动作";
            return `- 「${scope.label ?? scope.id}」(${scope.id})：可见 ${scope.visible} / 共 ${scope.total}，还有 ${
              scope.total - scope.visible
            } 项未展示；${explore}`;
          })
          .join("\n")
      : "（当前可见内容已全部展示）";

    return (
      `\n\n## 当前页面可执行的动作\n${list}` +
      `\n\n## 有内容未展示的区域\n${regions}` +
      `\n\n若目标任务不在上面，先调用探索动作把内容带进可见区，再重新查看动作列表。` +
      `\n\n## 当前页面状态\n${JSON.stringify(snapshot.state)}`
    );
  }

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

    // 3. 权限决策（fail-closed）
    try {
      await policy.check({ id, kind, description, args });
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
    if (!binding.isAvailable()) {
      return new ActionError("ACTION_UNAVAILABLE", `元素当前不可用: ${id}`).toResult();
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

  async function run(userInput: string): Promise<string> {
    const messages: LlmMessage[] = [{ role: "user", content: userInput }];
    const signatures = new Map<string, number>();
    let errors = 0;

    for (let turn = 0; turn < maxTurns; turn++) {
      const result = await llm(
        [{ role: "system", content: systemPrompt + renderContext() }, ...messages],
        registry.toolSchemas(),
      );
      onEvent?.({ type: "model" });

      if (!result.toolCalls || result.toolCalls.length === 0) {
        onEvent?.({ type: "final" });
        return result.content ?? "";
      }

      messages.push({ role: "assistant", content: result.content ?? "", toolCalls: result.toolCalls });

      for (const call of result.toolCalls) {
        const signature = `${call.name}|${call.arguments}`;
        const seen = (signatures.get(signature) ?? 0) + 1;
        signatures.set(signature, seen);

        const out: ExecResult =
          seen >= loopThreshold
            ? new ActionError("LOOP_DETECTED", `重复调用 ${seen} 次: ${call.name}`).toResult()
            : await execute(call.name, call.arguments);

        if ("error" in out) errors += 1;
        messages.push({ role: "tool", content: JSON.stringify(out), toolCallId: call.id, name: call.name });
        onEvent?.({ type: "action", id: call.name, args: safeParse(call.arguments), result: out });
      }

      if (errors >= errorBudget) {
        messages.push({
          role: "user",
          content: "连续失败过多。请基于当前信息直接给出最终回答，不要再调用动作。",
        });
      }
    }

    return "（已达到最大轮数，任务未在限定步数内完成）";
  }

  return {
    execute,
    run,
    snapshot: () => registry.snapshot(),
  };
}

function safeParse(json: string): Record<string, unknown> {
  try {
    return json ? (JSON.parse(json) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
