import { shallowRef } from "vue";
import type { Confirm, ConfirmRequest } from "@plingjs/core";
import type { ApprovalChallengeView } from "./approval-receipt";

export interface ExternalApprovalRequest extends ConfirmRequest {
  requestedAt: number;
  expiresAt: number;
  /** 由 installOrderSurface 从 Surface 请求上下文补上；审批后端据此绑定回执。 */
  requestId?: string;
  capability?: string;
  record?: string | null;
  agentId?: string;
  sessionId?: string;
  /** 桥收到的原始 wire 参数；审批展示与 hash 用这份，避免把 executor 还原后的敏感真值送出页面执行边界。 */
  wireArgs?: Record<string, unknown>;
  /** 审批后端签发的挑战视图；不含 challengeToken。 */
  challenge?: ApprovalChallengeView;
}

export interface ExternalApprovalOptions {
  /** 用户多久没处理就按拒绝处理（默认 2 分钟） */
  timeoutMs?: number;
  /**
   * 在展示确认面板前向后端申请 challenge。只返回可展示的挑战视图；challengeToken
   * 与后续 receipt token 必须留在授权客户端内部，不能写回 request。
   */
  prepare?: (request: ExternalApprovalRequest) => Promise<ApprovalChallengeView>;
  /**
   * 用户在页面点“允许本次”之后的授权动作。
   *
   * 只有返回 true 才放行 executor；抛错、超时或返回 false 都按拒绝处理。
   * 这里适合接“向后端换一次性 receipt 并消费”的门禁；token 不应写回 request。
   */
  authorize?: (request: ExternalApprovalRequest) => Promise<boolean>;
}

export interface ApprovalInvocation {
  requestId: string;
  capability: string;
  record: string | null;
  agentId: string;
  sessionId: string;
  wireArgs: Record<string, unknown>;
}

export type ExternalApprovalPhase = "preparing" | "idle" | "authorizing";

/**
 * 页面侧真人确认队列。
 *
 * 外部 Agent 只能收到「有一笔操作在等确认」，拿不到批准按钮。超时按拒绝处理；
 * 同一时刻只展示一笔，旧请求会被拒绝，避免两个请求互相覆盖。
 * 若配置了 authorize，用户点允许后还要等它成功，executor 才会继续。
 */
export function createExternalApproval(options: ExternalApprovalOptions = {}) {
  const timeoutMs = options.timeoutMs ?? 120_000;
  const current = shallowRef<ExternalApprovalRequest | null>(null);
  const phase = shallowRef<ExternalApprovalPhase>("idle");
  const error = shallowRef<string | null>(null);
  let resolve: ((decision: boolean | "always") => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let authorizing = false;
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
    phase.value = "idle";
    emit(null);
    done?.(decision);
  };

  const confirm = (request: ConfirmRequest, invocation?: ApprovalInvocation): Promise<boolean | "always"> =>
    new Promise((done) => {
      // 同一页面只展示一个确认；旧请求若还在，先拒绝，避免两个 Agent 互相覆盖。
      if (resolve) settle(false);
      resolve = done;
      const requestedAt = Date.now();
      error.value = null;
      phase.value = "idle";
      const entry: ExternalApprovalRequest = {
        ...request,
        ...(invocation ?? {}),
        requestedAt,
        expiresAt: requestedAt + timeoutMs,
      };
      current.value = entry;
      emit(entry);
      timer = setTimeout(() => {
        if (current.value === entry) {
          error.value = "确认超时，操作已拒绝。";
          settle(false);
        }
      }, timeoutMs);

      if (options.prepare) {
        phase.value = "preparing";
        void options.prepare(entry)
          .then((challenge) => {
            if (current.value !== entry || resolve !== done) return;
            current.value = { ...entry, challenge };
            phase.value = "idle";
            emit(current.value);
          })
          .catch((reason) => {
            if (current.value !== entry || resolve !== done) return;
            error.value = reason instanceof Error ? reason.message : String(reason);
            settle(false);
          });
      }
    });

  const decide = async (approved: boolean): Promise<void> => {
    const request = current.value;
    const done = resolve;
    if (!request || !done || authorizing || phase.value === "preparing") return;
    if (!approved || !options.authorize) {
      settle(approved);
      return;
    }

    authorizing = true;
    phase.value = "authorizing";
    error.value = null;
    try {
      const allowed = await options.authorize(request);
      // 等待授权期间可能已经超时、被新请求替换或页面关闭；那时不能再放行。
      if (current.value !== request || resolve !== done) return;
      if (!allowed) {
        error.value = "审批后端没有签发有效挑战或回执，操作未执行。";
        settle(false);
        return;
      }
      settle(true);
    } catch (reason) {
      if (current.value !== request || resolve !== done) return;
      error.value = reason instanceof Error ? reason.message : String(reason);
      settle(false);
    } finally {
      authorizing = false;
    }
  };

  const close = (): void => {
    if (resolve) settle(false);
    listeners.clear();
  };

  const clearError = (): void => {
    error.value = null;
  };

  const subscribe = (listener: (request: ExternalApprovalRequest | null) => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { current, phase, error, confirm, decide, clearError, close, subscribe, timeoutMs };
}

export type ExternalApproval = ReturnType<typeof createExternalApproval>;
