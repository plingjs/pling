import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export const APPROVAL_ERRORS = Object.freeze({
  APPROVAL_NOT_FOUND: { status: 404, message: "审批挑战或回执不存在" },
  APPROVAL_EXPIRED: { status: 410, message: "审批挑战或回执已过期" },
  APPROVAL_ALREADY_USED: { status: 409, message: "审批回执已经被消费" },
  APPROVAL_ALREADY_GRANTED: { status: 409, message: "这次审批挑战已经签发过回执" },
  APPROVAL_BINDING_MISMATCH: { status: 403, message: "审批回执与本次操作绑定不一致" },
  APPROVAL_INVALID_REQUEST: { status: 400, message: "审批请求格式不正确" },
  APPROVAL_SESSION_REQUIRED: { status: 401, message: "没有有效的用户会话" },
  APPROVAL_INTERNAL_ERROR: { status: 500, message: "审批后端内部错误" },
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

const DRAFT_FIELDS = ["requestId", "capability", "record", "argsHash", "agentId", "sessionId", "expiresAt"];

function normalizeFields(input, fields, label) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApprovalError("APPROVAL_INVALID_REQUEST", `${label}必须是对象`);
  }
  const out = {};
  for (const field of fields) {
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

/** 页面提交的是 challenge 草稿；challengeId 与 userId 只能由后端补上。 */
export function normalizeDraft(input) {
  return normalizeFields(input, DRAFT_FIELDS, "审批挑战草稿");
}

function tokenHash(token) {
  return createHash("sha256").update(String(token), "utf8").digest("hex");
}

function sameHash(left, right) {
  const a = Buffer.from(String(left), "hex");
  const b = Buffer.from(String(right), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function requiredString(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApprovalError("APPROVAL_INVALID_REQUEST", `${field} 必须是非空字符串`);
  }
  return value.trim();
}

/**
 * 参考审批存储：后端签发 challenge，绑定由后端保管，回执只以 token hash 保存。
 *
 * 页面只能提交一份「草稿」；后端负责生成 challengeId、challengeToken、userId 与最终
 * expiresAt，并在 grant/consume 时只引用服务端保存的绑定。这样页面无法在 grant 阶段
 * 换掉 request / capability / record / 参数 hash，也无法伪造一个后端没签发过的 challenge。
 *
 * 这不是业务事务。生产实现必须把「消费 receipt」与「执行真实业务写操作」放进同一次
 * 后端事务；否则消费成功后业务失败，会让这次批准被白白用掉（或产生更糟的竞态）。
 */
export function createApprovalStore(options = {}) {
  const now = options.now ?? (() => Date.now());
  const challengeTtlMs = options.challengeTtlMs ?? 120_000;
  const receiptTtlMs = options.receiptTtlMs ?? 60_000;
  const challenges = new Map();
  const receipts = new Map();
  const receiptsByTokenHash = new Map();

  const createChallenge = ({ draft: rawDraft, userId }) => {
    const draft = normalizeDraft(rawDraft);
    const owner = requiredString(userId, "userId");
    const at = now();
    if (draft.expiresAt <= at) throw new ApprovalError("APPROVAL_EXPIRED");

    const expiresAt = Math.min(draft.expiresAt, at + challengeTtlMs);
    if (expiresAt <= at) throw new ApprovalError("APPROVAL_EXPIRED");

    const challengeId = `apc_${randomBytes(16).toString("base64url")}`;
    const challengeToken = `apx_${randomBytes(32).toString("base64url")}`;
    const binding = { challengeId, ...draft, userId: owner, expiresAt };
    const challenge = {
      challengeId,
      tokenHash: tokenHash(challengeToken),
      userId: owner,
      binding,
      issuedAt: at,
      expiresAt,
      grantedAt: null,
      receiptId: null,
    };
    challenges.set(challengeId, challenge);
    return { challengeId, challengeToken, expiresAt };
  };

  const grant = ({ challengeId: rawChallengeId, challengeToken, userId }) => {
    const challengeId = requiredString(rawChallengeId, "challengeId");
    const owner = requiredString(userId, "userId");
    if (typeof challengeToken !== "string" || !challengeToken.startsWith("apx_")) {
      throw new ApprovalError("APPROVAL_NOT_FOUND");
    }

    const challenge = challenges.get(challengeId);
    if (!challenge || !sameHash(challenge.tokenHash, tokenHash(challengeToken))) {
      throw new ApprovalError("APPROVAL_NOT_FOUND");
    }
    if (challenge.userId !== owner) {
      throw new ApprovalError("APPROVAL_BINDING_MISMATCH", "审批挑战不属于当前用户会话");
    }

    const at = now();
    if (challenge.expiresAt <= at) throw new ApprovalError("APPROVAL_EXPIRED");
    if (challenge.grantedAt !== null) throw new ApprovalError("APPROVAL_ALREADY_GRANTED");

    const expiresAt = Math.min(challenge.expiresAt, at + receiptTtlMs);
    if (expiresAt <= at) throw new ApprovalError("APPROVAL_EXPIRED");

    const token = `apr_${randomBytes(32).toString("base64url")}`;
    const receiptId = `rcp_${randomUUID()}`;
    const receipt = {
      receiptId,
      tokenHash: tokenHash(token),
      challengeId,
      binding: { ...challenge.binding },
      issuedAt: at,
      expiresAt,
      consumedAt: null,
    };
    receipts.set(receiptId, receipt);
    receiptsByTokenHash.set(receipt.tokenHash, receiptId);
    challenge.grantedAt = at;
    challenge.receiptId = receiptId;
    return { token, receiptId, expiresAt };
  };

  const consume = ({ token, challengeId: rawChallengeId, userId }) => {
    if (typeof token !== "string" || !token.startsWith("apr_")) {
      throw new ApprovalError("APPROVAL_NOT_FOUND");
    }
    const challengeId = requiredString(rawChallengeId, "challengeId");
    const owner = requiredString(userId, "userId");

    const receiptId = receiptsByTokenHash.get(tokenHash(token));
    const receipt = receiptId ? receipts.get(receiptId) : null;
    if (!receipt) throw new ApprovalError("APPROVAL_NOT_FOUND");
    if (receipt.binding.userId !== owner) {
      throw new ApprovalError("APPROVAL_BINDING_MISMATCH", "审批回执不属于当前用户会话");
    }
    if (receipt.challengeId !== challengeId) {
      throw new ApprovalError("APPROVAL_BINDING_MISMATCH", "审批回执与当前审批挑战不一致");
    }

    const challenge = challenges.get(challengeId);
    if (!challenge || challenge.receiptId !== receipt.receiptId || challenge.userId !== owner) {
      throw new ApprovalError("APPROVAL_BINDING_MISMATCH", "审批挑战与回执不匹配");
    }
    if (receipt.consumedAt !== null) throw new ApprovalError("APPROVAL_ALREADY_USED");
    if (receipt.expiresAt <= now()) throw new ApprovalError("APPROVAL_EXPIRED");

    receipt.consumedAt = now();
    return { receiptId: receipt.receiptId, challengeId, consumedAt: receipt.consumedAt, expiresAt: receipt.expiresAt };
  };

  /** 审计视图：永不返回 challengeToken、receipt token 或 tokenHash。 */
  const inspect = (receiptId) => {
    const receipt = receipts.get(String(receiptId ?? ""));
    if (!receipt) return null;
    return {
      receiptId: receipt.receiptId,
      challengeId: receipt.challengeId,
      binding: { ...receipt.binding },
      issuedAt: receipt.issuedAt,
      expiresAt: receipt.expiresAt,
      consumedAt: receipt.consumedAt,
    };
  };

  const inspectChallenge = (challengeId) => {
    const challenge = challenges.get(String(challengeId ?? ""));
    if (!challenge) return null;
    return {
      challengeId: challenge.challengeId,
      userId: challenge.userId,
      binding: { ...challenge.binding },
      issuedAt: challenge.issuedAt,
      expiresAt: challenge.expiresAt,
      grantedAt: challenge.grantedAt,
      receiptId: challenge.receiptId,
    };
  };

  return { createChallenge, grant, consume, inspect, inspectChallenge, challengeTtlMs, receiptTtlMs };
}
