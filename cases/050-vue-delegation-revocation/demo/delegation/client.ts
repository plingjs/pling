import type { SurfaceSession } from "@plingjs/surface";

export interface DelegationSessionView {
  userId: string;
  expiresAt: number;
}

export interface DelegationCredentialView {
  credentialId: string;
  delegationId: string;
  sessionId: string;
  agentId: string;
  userId: string;
  scope: string[];
  issuedAt: number;
  expiresAt: number;
  revokedAt?: number;
}

export interface IssuedDelegation extends DelegationCredentialView {
  token: string;
}

export type DelegationEventReason = "revoked" | "rotated";

/** 后端广播的安全事件：只有关联 id 与失效原因，不含 token 或业务参数。 */
export interface DelegationInvalidationEvent {
  type: "credential_revoked";
  reason: DelegationEventReason;
  at: number;
  credentialId: string;
  delegationId: string;
  sessionId: string;
  userId: string;
  agentId: string;
  replacedBy?: string;
}

export type DelegationEventState = "connecting" | "open" | "reconnecting" | "closed" | "unavailable";

export interface DelegationEventConnection {
  close(): void;
}

export class DelegationClientError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = "DelegationClientError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isCredentialView(value: unknown): value is DelegationCredentialView {
  if (!isRecord(value)) return false;
  return (
    typeof value.credentialId === "string" &&
    typeof value.delegationId === "string" &&
    typeof value.sessionId === "string" &&
    typeof value.agentId === "string" &&
    typeof value.userId === "string" &&
    Array.isArray(value.scope) &&
    value.scope.every((item) => typeof item === "string") &&
    typeof value.issuedAt === "number" &&
    typeof value.expiresAt === "number" &&
    (value.revokedAt === undefined || typeof value.revokedAt === "number")
  );
}

function isIssued(value: unknown): value is IssuedDelegation {
  if (!isRecord(value)) return false;
  if (typeof value.token !== "string" || !value.token.startsWith("plg_dlg_")) return false;
  return isCredentialView(value);
}

function isInvalidationEvent(value: unknown): value is DelegationInvalidationEvent {
  if (!isRecord(value)) return false;
  return (
    value.type === "credential_revoked" &&
    (value.reason === "revoked" || value.reason === "rotated") &&
    typeof value.at === "number" &&
    typeof value.credentialId === "string" &&
    typeof value.delegationId === "string" &&
    typeof value.sessionId === "string" &&
    typeof value.userId === "string" &&
    typeof value.agentId === "string" &&
    (value.replacedBy === undefined || typeof value.replacedBy === "string")
  );
}

function normalizeInvalidationEvent(value: unknown): DelegationInvalidationEvent | null {
  if (!isInvalidationEvent(value)) return null;
  return {
    type: "credential_revoked",
    reason: value.reason,
    at: value.at,
    credentialId: value.credentialId,
    delegationId: value.delegationId,
    sessionId: value.sessionId,
    userId: value.userId,
    agentId: value.agentId,
    ...(value.replacedBy === undefined ? {} : { replacedBy: value.replacedBy }),
  };
}

/** 把后端验证过的安全视图映射成 Surface 会话；token 不在这份对象里。 */
export function toSurfaceSession(credential: DelegationCredentialView): SurfaceSession {
  return {
    agentId: credential.agentId,
    sessionId: credential.sessionId,
    userId: credential.userId,
    expiresAt: credential.expiresAt,
    scope: [...credential.scope],
    delegationId: credential.delegationId,
    ...(credential.revokedAt === undefined ? {} : { revokedAt: credential.revokedAt }),
  };
}

export function maskToken(token: string | null): string {
  if (!token) return "未签发";
  return `${token.slice(0, 10)}…${token.slice(-6)}`;
}

export interface DelegationClientOptions {
  /** 默认 /delegation；开发时由 Vite 同源代理到凭证后端 */
  baseUrl?: string;
  fetch?: typeof fetch;
  /** 测试或宿主自定义实现；默认使用浏览器 EventSource */
  eventSource?: typeof EventSource;
}

export function createDelegationClient(options: DelegationClientOptions = {}) {
  const baseUrl = (options.baseUrl ?? "/delegation").replace(/\/$/, "");
  const request = options.fetch ?? fetch;
  let sessionPromise: Promise<DelegationSessionView> | null = null;

  const requestJson = async (path: string, init: RequestInit = {}): Promise<Record<string, unknown>> => {
    const headers = new Headers(init.headers);
    headers.set("accept", "application/json");
    if (init.body) headers.set("content-type", "application/json");
    const response = await request(`${baseUrl}${path}`, {
      ...init,
      credentials: "same-origin",
      headers,
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok || !isRecord(body) || body.ok === false) {
      const error = isRecord(body) && isRecord(body.error) ? body.error : null;
      throw new DelegationClientError(
        typeof error?.code === "string" ? error.code : "DELEGATION_BACKEND_ERROR",
        typeof error?.message === "string" ? error.message : `凭证后端返回 HTTP ${response.status}`,
        response.status,
      );
    }
    return body;
  };

  const credentialOf = (body: Record<string, unknown>): DelegationCredentialView => {
    if (!isCredentialView(body.credential)) {
      throw new DelegationClientError("DELEGATION_BACKEND_ERROR", "凭证后端返回了无效的安全视图");
    }
    return body.credential;
  };

  const issuedOf = (body: Record<string, unknown>): IssuedDelegation => {
    if (!isIssued(body.credential)) {
      throw new DelegationClientError("DELEGATION_BACKEND_ERROR", "凭证后端返回了无效的签发结果");
    }
    return body.credential;
  };

  const ensureSession = (): Promise<DelegationSessionView> => {
    if (!sessionPromise) {
      sessionPromise = requestJson("/session")
        .then((body) => {
          if (typeof body.userId !== "string" || !body.userId || typeof body.expiresAt !== "number") {
            throw new DelegationClientError("DELEGATION_BACKEND_ERROR", "凭证后端没有返回有效用户会话");
          }
          return { userId: body.userId, expiresAt: body.expiresAt };
        })
        .catch((reason) => {
          sessionPromise = null;
          throw reason;
        });
    }
    return sessionPromise;
  };

  const issue = async (input: {
    agentId: string;
    scope: readonly string[];
    ttlMs?: number;
  }): Promise<IssuedDelegation> => {
    const body = await requestJson("/issue", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return issuedOf(body);
  };

  const introspect = async (token: string): Promise<DelegationCredentialView> => {
    const body = await requestJson("/introspect", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    return credentialOf(body);
  };

  const refresh = async (token: string): Promise<IssuedDelegation> => {
    const body = await requestJson("/refresh", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    return issuedOf(body);
  };

  const revoke = async (token: string): Promise<DelegationCredentialView> => {
    const body = await requestJson("/revoke", {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    return credentialOf(body);
  };

  const openEvents = (
    onEvent: (event: DelegationInvalidationEvent) => void,
    onState?: (state: DelegationEventState) => void,
  ): DelegationEventConnection => {
    const Source = options.eventSource ?? (typeof EventSource === "undefined" ? undefined : EventSource);
    if (!Source) {
      onState?.("unavailable");
      throw new DelegationClientError(
        "DELEGATION_EVENT_SOURCE_UNAVAILABLE",
        "当前环境没有 EventSource，无法订阅撤销广播",
      );
    }

    onState?.("connecting");
    const source = new Source(`${baseUrl}/events`, { withCredentials: true });
    const handle = (event: Event) => {
      const message = event as MessageEvent<unknown>;
      if (typeof message.data !== "string") return;
      try {
        const value: unknown = JSON.parse(message.data);
        const event = normalizeInvalidationEvent(value);
        if (event) onEvent(event);
      } catch {
        // 坏事件不能打断 EventSource 的自动重连。
      }
    };
    source.addEventListener("credential_revoked", handle);
    source.onopen = () => onState?.("open");
    source.onerror = () => onState?.("reconnecting");

    return {
      close: () => {
        source.removeEventListener("credential_revoked", handle);
        source.close();
        onState?.("closed");
      },
    };
  };

  return { ensureSession, issue, introspect, refresh, revoke, openEvents };
}
