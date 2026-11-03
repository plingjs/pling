import type { DelegationInvalidationEvent } from "@plingjs/delegation";

/**
 * 同一次凭证变化只应产生一条 outbox 行。store 与 handler 的 publish 使用同一个 key，
 * 第二次写入由唯一索引静默去重。
 */
export function delegationEventDedupeKey(event: DelegationInvalidationEvent): string {
  return `${event.reason}:${event.credentialId}`;
}

function requiredString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** 只允许传输白名单字段；未知字段、token、hash、Cookie 都在这里被丢弃。 */
export function publicDelegationEvent(raw: unknown): DelegationInvalidationEvent | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.type !== "credential_revoked") return null;
  if (value.reason !== "revoked" && value.reason !== "rotated") return null;
  if (!Number.isFinite(value.at)) return null;
  if (
    !requiredString(value.credentialId) ||
    !requiredString(value.delegationId) ||
    !requiredString(value.sessionId) ||
    !requiredString(value.userId) ||
    !requiredString(value.agentId)
  ) {
    return null;
  }
  return {
    type: "credential_revoked",
    reason: value.reason,
    at: value.at as number,
    credentialId: value.credentialId,
    delegationId: value.delegationId,
    sessionId: value.sessionId,
    userId: value.userId,
    agentId: value.agentId,
    ...(requiredString(value.replacedBy) ? { replacedBy: value.replacedBy } : {}),
  };
}
