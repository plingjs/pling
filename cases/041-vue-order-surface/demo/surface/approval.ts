import { shallowRef } from "vue";
import type { Confirm, ConfirmRequest } from "@plingjs/core";

export interface ExternalApprovalRequest extends ConfirmRequest {
  requestedAt: number;
}

export function createExternalApproval() {
  const current = shallowRef<ExternalApprovalRequest | null>(null);
  let resolve: ((decision: boolean | "always") => void) | null = null;

  const confirm: Confirm = (request) =>
    new Promise((done) => {
      // 同一页面只展示一个确认；旧请求若还在，先拒绝，避免两个 Agent 互相覆盖。
      resolve?.(false);
      resolve = done;
      current.value = { ...request, requestedAt: Date.now() };
    });

  const decide = (approved: boolean): void => {
    resolve?.(approved);
    resolve = null;
    current.value = null;
  };

  const close = (): void => {
    resolve?.(false);
    resolve = null;
    current.value = null;
  };

  return { current, confirm, decide, close };
}
