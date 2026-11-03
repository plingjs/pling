import type { ExternalApprovalRequest } from "./approval";

export interface ApprovalSessionView {
  userId: string;
  expiresAt: number;
}

/** 可以安全展示在页面上的挑战视图；不含 challengeToken 或 receipt token。 */
export interface ApprovalChallengeView {
  challengeId: string;
  expiresAt: number;
}

export interface ApprovalReceiptClientOptions {
  /** 默认 /approval；开发时由 Vite 同源代理到审批后端 */
  baseUrl?: string;
  fetch?: typeof fetch;
}

export class ApprovalReceiptError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = "ApprovalReceiptError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const item = (value as Record<string, unknown>)[key];
      if (item !== undefined) out[key] = canonicalize(item);
    }
    return out;
  }
  return value;
}

/** 稳定的参数语义：对象键排序，数组保持顺序。 */
export function canonicalArgsJson(args: Record<string, unknown>): string {
  return JSON.stringify(canonicalize(args));
}

export async function sha256Hex(value: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new ApprovalReceiptError("APPROVAL_CAPABILITY_MISSING", "当前浏览器没有 Web Crypto，无法计算参数 hash");
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hashApprovalArgs(args: Record<string, unknown>): Promise<string> {
  return sha256Hex(canonicalArgsJson(args));
}

interface PreparedChallenge extends ApprovalChallengeView {
  challengeToken: string;
  receiptToken?: string;
  receiptId?: string;
  grantPromise?: Promise<string>;
  consumed?: boolean;
}

function challengeKey(request: ExternalApprovalRequest): string {
  if (!request.requestId || !request.capability || !request.agentId || !request.sessionId) {
    throw new ApprovalReceiptError("APPROVAL_CONTEXT_MISSING", "审批请求缺少 Surface 调用上下文，无法绑定挑战");
  }
  return request.requestId;
}

/**
 * 页面侧 receipt 客户端。
 *
 * 顺序固定为：用户会话 → 后端签发 challenge → 用户允许 → grant → consume。
 * challengeToken 与 receipt token 只存在于模块内存和页面/审批后端之间的 HTTP 响应里，
 * 不写进 registry、Surface 包络、桥消息、聊天历史或页面展示。
 */
export function createApprovalReceiptClient(options: ApprovalReceiptClientOptions = {}) {
  const baseUrl = (options.baseUrl ?? "/approval").replace(/\/$/, "");
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  let sessionPromise: Promise<ApprovalSessionView> | null = null;
  const preparations = new Map<string, Promise<PreparedChallenge>>();

  const requestJson = async (path: string, init?: RequestInit): Promise<Record<string, unknown>> => {
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        credentials: "same-origin",
        ...init,
        headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...(init?.headers ?? {}) },
      });
    } catch (reason) {
      throw new ApprovalReceiptError(
        "APPROVAL_BACKEND_UNREACHABLE",
        reason instanceof Error ? `无法连接审批后端：${reason.message}` : "无法连接审批后端",
      );
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // 下面统一报协议错误；不回显响应正文，避免意外把 token 带进异常。
    }
    if (!response.ok || !isRecord(body) || body.ok === false) {
      const error = isRecord(body) && isRecord(body.error) ? body.error : null;
      throw new ApprovalReceiptError(
        typeof error?.code === "string" ? error.code : "APPROVAL_BACKEND_ERROR",
        typeof error?.message === "string" ? error.message : `审批后端返回 HTTP ${response.status}`,
        response.status,
      );
    }
    return body;
  };

  const ensureSession = (): Promise<ApprovalSessionView> => {
    if (!sessionPromise) {
      sessionPromise = requestJson("/session")
        .then((body) => {
          if (typeof body.userId !== "string" || !body.userId) {
            throw new ApprovalReceiptError("APPROVAL_SESSION_REQUIRED", "审批后端没有返回有效用户会话");
          }
          return { userId: body.userId, expiresAt: Number(body.expiresAt) || 0 };
        })
        .catch((reason) => {
          sessionPromise = null;
          throw reason;
        });
    }
    return sessionPromise;
  };

  const ensurePrepared = (request: ExternalApprovalRequest): Promise<PreparedChallenge> => {
    const key = challengeKey(request);
    const existing = preparations.get(key);
    if (existing) return existing;

    const pending = (async () => {
      await ensureSession();
      const argsHash = await hashApprovalArgs(request.wireArgs ?? request.args);
      const body = await requestJson("/challenge", {
        method: "POST",
        body: JSON.stringify({
          draft: {
            requestId: request.requestId,
            capability: request.capability,
            record: request.record ?? null,
            argsHash,
            agentId: request.agentId,
            sessionId: request.sessionId,
            expiresAt: request.expiresAt,
          },
        }),
      });

      if (
        typeof body.challengeId !== "string" ||
        !body.challengeId.startsWith("apc_") ||
        typeof body.challengeToken !== "string" ||
        !body.challengeToken.startsWith("apx_") ||
        !Number.isFinite(body.expiresAt)
      ) {
        throw new ApprovalReceiptError("APPROVAL_BACKEND_ERROR", "审批后端没有签发有效挑战");
      }
      return {
        challengeId: body.challengeId,
        challengeToken: body.challengeToken,
        expiresAt: Number(body.expiresAt),
      };
    })();

    preparations.set(key, pending);
    pending.catch(() => {
      if (preparations.get(key) === pending) preparations.delete(key);
    });
    return pending;
  };

  /** 在展示确认面板前调用；返回可展示的 challenge 视图。 */
  const prepare = async (request: ExternalApprovalRequest): Promise<ApprovalChallengeView> => {
    const prepared = await ensurePrepared(request);
    return { challengeId: prepared.challengeId, expiresAt: prepared.expiresAt };
  };

  const authorize = async (request: ExternalApprovalRequest): Promise<boolean> => {
    const prepared = await ensurePrepared(request);
    if (prepared.consumed) {
      throw new ApprovalReceiptError("APPROVAL_ALREADY_USED", "这次操作的一次性审批回执已经被消费");
    }

    let token = prepared.receiptToken;
    if (!token) {
      if (!prepared.grantPromise) {
        prepared.grantPromise = (async () => {
          const granted = await requestJson("/grant", {
            method: "POST",
            body: JSON.stringify({
              challengeId: prepared.challengeId,
              challengeToken: prepared.challengeToken,
            }),
          });
          if (typeof granted.token !== "string" || !granted.token.startsWith("apr_")) {
            throw new ApprovalReceiptError("APPROVAL_BACKEND_ERROR", "审批后端没有签发有效回执");
          }
          prepared.receiptId = typeof granted.receiptId === "string" ? granted.receiptId : undefined;
          return granted.token;
        })();
      }
      try {
        token = await prepared.grantPromise;
        prepared.receiptToken = token;
      } catch (reason) {
        prepared.grantPromise = undefined;
        throw reason;
      }
    }

    await requestJson("/consume", {
      method: "POST",
      body: JSON.stringify({ token, challengeId: prepared.challengeId }),
    });
    prepared.consumed = true;
    return true;
  };

  return { prepare, authorize, ensureSession };
}
