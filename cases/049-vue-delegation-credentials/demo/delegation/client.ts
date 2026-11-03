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

  return { ensureSession, issue, introspect, refresh, revoke };
}
