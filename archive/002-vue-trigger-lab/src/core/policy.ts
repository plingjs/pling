import { ActionError } from "./errors";
import type { Kind } from "./types";

export interface ConfirmRequest {
  id: string;
  kind: Kind;
  description: string;
  args: Record<string, unknown>;
}

/** true = 批准本次；"always" = 始终允许（会话内）；false = 拒绝 */
export type Confirm = (request: ConfirmRequest) => Promise<boolean | "always">;

export interface Policy {
  /** 不通过则抛 ActionError（fail-closed） */
  check(request: ConfirmRequest): Promise<void>;
  alwaysAllow: Set<string>;
}

/**
 * 风险决策（对应参考实现的 PermissionManager）：
 *   read   → 放行
 *   write  → 已始终允许 → 放行；否则问用户
 *   danger → 强制问用户（且不提供「始终允许」）
 * 无确认通道 → 一律拒绝。
 */
export function createPolicy(confirm: Confirm | null = null): Policy {
  const alwaysAllow = new Set<string>();

  return {
    alwaysAllow,
    async check({ id, kind, description, args }) {
      if (kind === "read") return;
      if (kind === "write" && alwaysAllow.has(id)) return;

      if (!confirm) {
        throw new ActionError("PERMISSION_DENIED", `无确认通道，默认拒绝: ${id}`);
      }

      const decision = await confirm({ id, kind, description, args });
      if (decision === true) return;
      if (decision === "always" && kind !== "danger") {
        alwaysAllow.add(id);
        return;
      }
      throw new ActionError("PERMISSION_DENIED", `用户拒绝: ${id}`);
    },
  };
}
