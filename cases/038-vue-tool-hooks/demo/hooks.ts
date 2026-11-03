/**
 * 应用级工具钩子（demo 专用接线，不属于业务组件）。
 *
 * 这里演示两条最常见的横切规则：
 *   PreToolUse   删除订单前先过风控 —— 拦下来，业务函数根本不会执行；
 *   PostToolUse  导出完成后补充审计字段 —— 模型与「最近操作」看到的是改写后的回执。
 *
 * 关键在于它只出现在 `main.ts` 的 `createPling({ agent: { hooks } })` 里。
 * 页面组件、`<AgentDock />`、`v-tool` 声明都不用认识钩子。
 */
import { reactive } from "vue";
import { HookRegistry } from "@plingjs/agent";

export interface HookPolicy {
  /** 演示风控：打开时删除订单一律拦截 */
  blockDeletes: boolean;
  /** 导出成功后给回执补一份审计读数 */
  annotateExports: boolean;
}

/** 演示控制台直接改它；钩子每次执行时读取当前值，所以开关立即生效 */
export const hookPolicy = reactive<HookPolicy>({
  blockDeletes: true,
  annotateExports: true,
});

export interface HookLogEntry {
  seq: number;
  stage: "pre" | "post";
  id: string;
  detail: string;
}

/** 讲课读数：谁在什么时候接管了哪一步（不是业务审计，也不是框架事件流） */
export const hookLog = reactive<HookLogEntry[]>([]);
let hookSeq = 0;

export function clearHookLog(): void {
  hookLog.splice(0, hookLog.length);
  hookSeq = 0;
}

function log(stage: HookLogEntry["stage"], id: string, detail: string): void {
  hookLog.unshift({ seq: ++hookSeq, stage, id, detail });
  if (hookLog.length > 20) hookLog.pop();
}

export function createDemoHooks(policy: HookPolicy = hookPolicy): HookRegistry {
  const hooks = new HookRegistry();

  hooks.addPreToolUse(({ id }) => {
    if (!policy.blockDeletes || !id.startsWith("remove@order:")) return;
    const orderId = id.slice("remove@order:".length);
    const reason = `演示风控：删除 ${orderId} 需要管理员审批（关闭「删除风控」后可重试）`;
    log("pre", id, `已拦截：${reason}`);
    return { blocked: true, reason };
  });

  hooks.addPostToolUse(({ id, result }) => {
    if (!policy.annotateExports || id !== "export_orders_csv" || !("result" in result)) return;
    const receipt = result.result;
    if (!receipt || typeof receipt !== "object") return;

    const data = (receipt as { data?: unknown }).data;
    log("post", id, "已给导出回执补充 audited: true（模型看到的也是这一份）");
    return {
      result: {
        ...(receipt as Record<string, unknown>),
        data: {
          ...(data && typeof data === "object" ? (data as Record<string, unknown>) : {}),
          audited: true,
          auditedBy: "demo-hook",
        },
      },
    };
  });

  return hooks;
}
