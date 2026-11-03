import { createHash, randomBytes, randomUUID } from "node:crypto";

export const APPROVAL_ERRORS = Object.freeze({
  APPROVAL_NOT_FOUND: { status: 404, message: "审批回执不存在" },
  APPROVAL_EXPIRED: { status: 410, message: "审批挑战或回执已过期" },
  APPROVAL_ALREADY_USED: { status: 409, message: "审批回执已经被消费" },
  APPROVAL_ALREADY_GRANTED: { status: 409, message: "这次审批挑战已经签发过回执" },
  APPROVAL_BINDING_MISMATCH: { status: 403, message: "审批回执与本次操作绑定不一致" },
  APPROVAL_INVALID_REQUEST: { status: 400, message: "审批请求格式不正确" },
  APPROVAL_SESSION_REQUIRED: { status: 401, message: "没有有效的用户会话" },
});

export class ApprovalError extends Error {
  constructor(code, message) {
    const known = APPROVAL_ERRORS[code];
    super(message ?? known?.message ?? code);
    this.name = "ApprovalError";
    this.code = code;
    this.status = known?.status ?? 400;
  }
}

const BINDING_FIELDS = [
  "challengeId",
  "requestId",
  "capability",
  "record",
  "argsHash",
  "userId",
  "agentId",
  "sessionId",
  "expiresAt",
];

/** 只接受明确的绑定字段，避免调用方把 token、DOM 或任意业务对象混进回执。 */
export function normalizeBinding(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApprovalError("APPROVAL_INVALID_REQUEST", "审批绑定必须是对象");
  }
  const out = {};
  for (const field of BINDING_FIELDS) {
    const value = input[field];
    if (field === "record") {
      if (value !== null && typeof value !== "string") {
        throw new ApprovalError("APPROVAL_INVALID_REQUEST", "record 必须是字符串或 null");
      }
      out.record = value;
      continue;
    }
    if (field === "expiresAt") {
      if (!Number.isFinite(value) || value <= 0) {
        throw new ApprovalError("APPROVAL_INVALID_REQUEST", "expiresAt 必须是正的 Unix ms 时间");
      }
      out.expiresAt = value;
      continue;
    }
    if (typeof value !== "string" || !value.trim()) {
      throw new ApprovalError("APPROVAL_INVALID_REQUEST", `${field} 必须是非空字符串`);
    }
    out[field] = value.trim();
  }
  if (!/^[a-f0-9]{64}$/i.test(out.argsHash)) {
    throw new ApprovalError("APPROVAL_INVALID_REQUEST", "argsHash 必须是 SHA-256 十六进制字符串");
  }
  return out;
}

function tokenHash(token) {
  return createHash("sha256").update(String(token), "utf8").digest("hex");
}

function sameBinding(a, b) {
  return BINDING_FIELDS.every((field) => a[field] === b[field]);
}

/**
 * 参考审批存储：token 只以 SHA-256 哈希保存，签发与消费都是 fail-closed。
 *
 * 这不是业务事务。生产实现必须把「消费 receipt」与「执行真实业务写操作」放进同一次
 * 后端事务；否则消费成功后业务失败，会让这次批准被白白用掉（或产生更糟的竞态）。
 */
export function createApprovalStore(options = {}) {
  const now = options.now ?? (() => Date.now());
  const receiptTtlMs = options.receiptTtlMs ?? 60_000;
  const challenges = new Map();
  const receipts = new Map();

  const grant = ({ binding: rawBinding, userId }) => {
    const binding = normalizeBinding(rawBinding);
    if (!userId || binding.userId !== userId) {
      throw new ApprovalError("APPROVAL_BINDING_MISMATCH", "审批绑定里的 userId 与当前用户会话不一致");
    }
    const at = now();
    if (binding.expiresAt <= at) throw new ApprovalError("APPROVAL_EXPIRED");

    const existing = challenges.get(binding.challengeId);
    if (existing) {
      if (existing.userId !== userId || !sameBinding(existing.binding, binding)) {
        throw new ApprovalError("APPROVAL_BINDING_MISMATCH", "同一 challengeId 不能绑定到另一笔操作");
      }
      throw new ApprovalError("APPROVAL_ALREADY_GRANTED");
    }

    const token = `apr_${randomBytes(32).toString("base64url")}`;
    const receiptId = `rcp_${randomUUID()}`;
    const expiresAt = Math.min(binding.expiresAt, at + receiptTtlMs);
    const receipt = {
      receiptId,
      tokenHash: tokenHash(token),
      binding: { ...binding },
      issuedAt: at,
      expiresAt,
      consumedAt: null,
    };
    receipts.set(receiptId, receipt);
    challenges.set(binding.challengeId, { receiptId, userId, binding: { ...binding }, expiresAt });
    return { token, receiptId, expiresAt };
  };

  const consume = ({ token, binding: rawBinding, userId }) => {
    if (typeof token !== "string" || !token.startsWith("apr_")) {
      throw new ApprovalError("APPROVAL_NOT_FOUND");
    }
    const binding = normalizeBinding(rawBinding);
    if (!userId || binding.userId !== userId) {
      throw new ApprovalError("APPROVAL_BINDING_MISMATCH", "审批回执不属于当前用户会话");
    }

    const hash = tokenHash(token);
    let receipt = null;
    for (const candidate of receipts.values()) {
      if (candidate.tokenHash === hash) {
        receipt = candidate;
        break;
      }
    }
    if (!receipt) throw new ApprovalError("APPROVAL_NOT_FOUND");
    if (receipt.consumedAt !== null) throw new ApprovalError("APPROVAL_ALREADY_USED");
    if (receipt.expiresAt <= now()) throw new ApprovalError("APPROVAL_EXPIRED");
    if (!sameBinding(receipt.binding, binding)) throw new ApprovalError("APPROVAL_BINDING_MISMATCH");

    receipt.consumedAt = now();
    return { receiptId: receipt.receiptId, consumedAt: receipt.consumedAt, expiresAt: receipt.expiresAt };
  };

  /** 审计视图：永不返回 token 或 tokenHash。 */
  const inspect = (receiptId) => {
    const receipt = receipts.get(String(receiptId ?? ""));
    if (!receipt) return null;
    return {
      receiptId: receipt.receiptId,
      binding: { ...receipt.binding },
      issuedAt: receipt.issuedAt,
      expiresAt: receipt.expiresAt,
      consumedAt: receipt.consumedAt,
    };
  };

  return { grant, consume, inspect, receiptTtlMs };
}
