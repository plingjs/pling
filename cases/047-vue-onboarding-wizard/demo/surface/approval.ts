import { shallowRef } from "vue";
import type { Confirm, ConfirmRequest } from "@plingjs/core";

export interface ExternalApprovalRequest extends ConfirmRequest {
  requestedAt: number;
  expiresAt: number;
}

export interface ExternalApprovalOptions {
  /** 用户多久没处理就按拒绝处理（默认 2 分钟） */
  timeoutMs?: number;
}

/**
 * 页面侧真人确认队列。
 *
 * 外部 Agent 只能收到「有一笔操作在等确认」，拿不到批准按钮。超时按拒绝处理；
 * 同一时刻只展示一笔，旧请求会被拒绝，避免两个请求互相覆盖。
 */
export function createExternalApproval(options: ExternalApprovalOptions = {}) {
  const timeoutMs = options.timeoutMs ?? 120_000;
  const current = shallowRef<ExternalApprovalRequest | null>(null);
  let resolve: ((decision: boolean | "always") => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<(request: ExternalApprovalRequest | null) => void>();

  const emit = (request: ExternalApprovalRequest | null): void => {
    for (const listener of listeners) listener(request);
  };

  const settle = (decision: boolean | "always"): void => {
    const done = resolve;
    resolve = null;
    if (timer) clearTimeout(timer);
    timer = null;
    current.value = null;
    emit(null);
    done?.(decision);
  };

  const confirm: Confirm = (request) =>
    new Promise((done) => {
      // 同一页面只展示一个确认；旧请求若还在，先拒绝，避免两个 Agent 互相覆盖。
      if (resolve) settle(false);
      resolve = done;
      const requestedAt = Date.now();
      const entry: ExternalApprovalRequest = {
        ...request,
        requestedAt,
        expiresAt: requestedAt + timeoutMs,
      };
      current.value = entry;
      emit(entry);
      timer = setTimeout(() => {
        if (current.value === entry) settle(false);
      }, timeoutMs);
    });

  const decide = (approved: boolean | "always"): void => {
    if (resolve) settle(approved);
  };

  const close = (): void => {
    if (resolve) settle(false);
    listeners.clear();
  };

  const subscribe = (listener: (request: ExternalApprovalRequest | null) => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { current, confirm, decide, close, subscribe, timeoutMs };
}

export type ExternalApproval = ReturnType<typeof createExternalApproval>;
