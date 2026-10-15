import { ActionError } from "./errors";
import { actionShapeOf } from "./ids";
import type { Approval, Kind } from "./types";

export interface ConfirmRequest {
  id: string;
  /** 风险等级（面板 / 审计用；**决策不再看它**，看下面的 `approval`） */
  kind: Kind;
  /** 确认策略：由声明里的 `confirm` + `kind` 解析而来（`resolveApproval`） */
  approval: Approval;
  description: string;
  args: Record<string, unknown>;
}

/** true = 批准本次；"always" = 始终允许（会话内）；false = 拒绝 */
export type Confirm = (request: ConfirmRequest) => Promise<boolean | "always">;

export interface Policy {
  /** 不通过则抛 ActionError（fail-closed） */
  check(request: ConfirmRequest): Promise<void>;
  /**
   * 会话内「始终允许」的集合。存的是**动作形状**（`approve@order:`）而不是具体 id：
   * 元素级 id 太细，按 id 记等于让用户点 42 次。
   */
  alwaysAllow: Set<string>;
}

/**
 * 风险决策（对应参考实现的 PermissionManager）：
 *   none        → 放行
 *   ask         → 已「始终允许」（同形状）→ 放行；否则问用户
 *   ask-always  → 每次都问（不提供「始终允许」）
 * 无确认通道 → 一律拒绝。
 *
 * 这里的「要不要问」**不看 kind**：那是声明期的事（`confirm` 覆盖 + `kind` 兜底，
 * 在 registry/executor 里解析成 `approval`）。决策只看一个字段，规则就不会有两份。
 */
export function createPolicy(confirm: Confirm | null = null): Policy {
  const alwaysAllow = new Set<string>();

  return {
    alwaysAllow,
    async check(request) {
      const { id, approval } = request;
      const shape = actionShapeOf(id);
      if (approval === "none") return;
      if (approval === "ask" && (alwaysAllow.has(shape) || alwaysAllow.has(id))) return;

      if (!confirm) {
        throw new ActionError("PERMISSION_DENIED", `无确认通道，默认拒绝: ${id}`);
      }

      const decision = await confirm(request);
      if (decision === true) return;
      if (decision === "always" && approval === "ask") {
        alwaysAllow.add(shape);
        return;
      }
      throw new ActionError("PERMISSION_DENIED", `用户拒绝: ${id}`);
    },
  };
}
