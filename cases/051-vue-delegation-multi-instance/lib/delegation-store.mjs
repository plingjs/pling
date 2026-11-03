import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const DELEGATION_ERRORS = Object.freeze({
  DELEGATION_INVALID_REQUEST: { status: 400, message: "委托请求格式不正确" },
  DELEGATION_INVALID_CREDENTIAL: { status: 401, message: "委托凭证无效" },
  DELEGATION_EXPIRED: { status: 410, message: "委托凭证已过期" },
  DELEGATION_REVOKED: { status: 409, message: "委托凭证已撤销或已轮换" },
  DELEGATION_BINDING_MISMATCH: { status: 403, message: "凭证与当前用户或会话不匹配" },
  DELEGATION_INTERNAL_ERROR: { status: 500, message: "委托凭证后端内部错误" },
});

export class DelegationError extends Error {
  constructor(code, message) {
    const known = DELEGATION_ERRORS[code];
    super(message ?? known?.message ?? code);
    this.name = "DelegationError";
    this.code = code;
    this.status = known?.status ?? 400;
  }
}

const TOKEN_PREFIX = "plg_dlg_";
const DEFAULT_TTL_MS = 10 * 60_000;
const DEFAULT_MAX_TTL_MS = 60 * 60_000;
const MAX_SCOPE_ITEMS = 64;
const MAX_SCOPE_LENGTH = 200;
const STORE_VERSION = 1;

function invalid(message) {
  throw new DelegationError("DELEGATION_INVALID_REQUEST", message);
}

function requiredString(value, field, max = 200) {
  if (typeof value !== "string" || !value.trim()) invalid(`${field} 必须是非空字符串`);
  const text = value.trim();
  if (text.length > max) invalid(`${field} 不能超过 ${max} 个字符`);
  return text;
}

function positiveInteger(value, field) {
  if (!Number.isInteger(value) || value <= 0) invalid(`${field} 必须是正整数`);
  return value;
}

function normalizeScope(raw) {
  if (!Array.isArray(raw) || raw.length === 0) {
    invalid("scope 必须是非空的字符串数组");
  }
  if (raw.length > MAX_SCOPE_ITEMS) {
    invalid(`scope 最多包含 ${MAX_SCOPE_ITEMS} 项`);
  }
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const id = requiredString(item, "scope 中的能力 id", MAX_SCOPE_LENGTH);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function tokenHash(token) {
  return createHash("sha256").update(String(token), "utf8").digest("hex");
}

function sameHash(left, right) {
  const a = Buffer.from(String(left), "hex");
  const b = Buffer.from(String(right), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function safeView(record) {
  return {
    credentialId: record.credentialId,
    delegationId: record.delegationId,
    sessionId: record.sessionId,
    agentId: record.agentId,
    userId: record.userId,
    scope: [...record.scope],
    issuedAt: record.issuedAt,
    expiresAt: record.expiresAt,
    ...(record.revokedAt === null ? {} : { revokedAt: record.revokedAt }),
  };
}

/**
 * 委托凭证参考存储。
 *
 * 页面 / Agent 只拿到不透明 token；服务端只保存 token 的 SHA-256 哈希。凭证绑定
 * userId、agentId、服务端生成的 sessionId 与 scope。refresh 会换新 token，但保持同一
 * sessionId / delegationId；旧 token 立即失效。introspect 永远只返回安全视图，不返回 token
 * 或哈希。
 */
export function createDelegationStore(options = {}) {
  const now = options.now ?? (() => Date.now());
  const defaultTtlMs = positiveInteger(options.ttlMs ?? DEFAULT_TTL_MS, "ttlMs");
  const maxTtlMs = positiveInteger(options.maxTtlMs ?? DEFAULT_MAX_TTL_MS, "maxTtlMs");
  if (defaultTtlMs > maxTtlMs) invalid("ttlMs 不能大于 maxTtlMs");

  const byHash = new Map();
  const byId = new Map();

  const issue = (input = {}) => {
    const userId = requiredString(input.userId, "userId");
    const agentId = requiredString(input.agentId, "agentId");
    const scope = normalizeScope(input.scope);
    const ttlMs = input.ttlMs === undefined ? defaultTtlMs : positiveInteger(input.ttlMs, "ttlMs");
    if (ttlMs > maxTtlMs) invalid(`ttlMs 不能超过 ${maxTtlMs}`);

    const at = now();
    const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
    const record = {
      credentialId: `dcr_${randomBytes(16).toString("base64url")}`,
      delegationId: `del_${randomBytes(16).toString("base64url")}`,
      sessionId: `ses_${randomBytes(16).toString("base64url")}`,
      tokenHash: tokenHash(token),
      userId,
      agentId,
      scope,
      issuedAt: at,
      expiresAt: at + ttlMs,
      revokedAt: null,
    };
    byHash.set(record.tokenHash, record);
    byId.set(record.credentialId, record);
    return { token, ...safeView(record) };
  };

  const lookup = (token) => {
    if (typeof token !== "string" || !token.startsWith(TOKEN_PREFIX)) {
      throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
    }
    const digest = tokenHash(token);
    for (const record of byHash.values()) {
      if (sameHash(record.tokenHash, digest)) return record;
    }
    throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
  };

  const assertActive = (record) => {
    if (record.revokedAt !== null) throw new DelegationError("DELEGATION_REVOKED");
    if (record.expiresAt <= now()) throw new DelegationError("DELEGATION_EXPIRED");
  };

  const assertOwner = (record, userId) => {
    if (requiredString(userId, "userId") !== record.userId) {
      throw new DelegationError("DELEGATION_BINDING_MISMATCH");
    }
  };

  const introspect = ({ token } = {}) => {
    const record = lookup(token);
    assertActive(record);
    return safeView(record);
  };

  const refresh = ({ token, userId } = {}) => {
    const current = lookup(token);
    assertActive(current);
    assertOwner(current, userId);

    const at = now();
    const nextToken = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
    const next = {
      ...current,
      credentialId: `dcr_${randomBytes(16).toString("base64url")}`,
      tokenHash: tokenHash(nextToken),
      issuedAt: at,
      revokedAt: null,
    };
    current.revokedAt = at;
    byHash.set(next.tokenHash, next);
    byId.set(next.credentialId, next);
    return { token: nextToken, ...safeView(next) };
  };

  const revoke = ({ token, userId } = {}) => {
    const record = lookup(token);
    assertActive(record);
    assertOwner(record, userId);
    record.revokedAt = now();
    return safeView(record);
  };

  return {
    issue,
    introspect,
    refresh,
    revoke,
    /** 仅供同进程测试 / 运维检查使用；不返回 token 或哈希。 */
    size: () => byId.size,
  };
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function withFileLock(filePath, run, options = {}) {
  const lockPath = `${filePath}.lock`;
  const timeoutMs = options.timeoutMs ?? 2_000;
  const staleMs = options.staleMs ?? 10_000;
  const startedAt = Date.now();
  mkdirSync(dirname(filePath), { recursive: true });

  while (true) {
    let fd;
    try {
      fd = openSync(lockPath, "wx", 0o600);
      try {
        return run();
      } finally {
        closeSync(fd);
        try {
          unlinkSync(lockPath);
        } catch {
          // 锁文件已被清理，不影响本次操作。
        }
      }
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
      try {
        if (Date.now() - statSync(lockPath).mtimeMs > staleMs) {
          unlinkSync(lockPath);
          continue;
        }
      } catch (statError) {
        if (statError?.code === "ENOENT") continue;
        throw statError;
      }
      if (Date.now() - startedAt >= timeoutMs) {
        throw new DelegationError("DELEGATION_INTERNAL_ERROR", "共享凭证存储繁忙");
      }
      sleepSync(5);
    }
  }
}

function emptyState() {
  return { version: STORE_VERSION, credentials: {} };
}

function readState(filePath) {
  if (!existsSync(filePath)) return emptyState();
  const raw = readFileSync(filePath, "utf8");
  if (!raw.trim()) return emptyState();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new DelegationError("DELEGATION_INTERNAL_ERROR", "共享凭证存储已损坏");
  }
  if (!parsed || parsed.version !== STORE_VERSION || !parsed.credentials || typeof parsed.credentials !== "object") {
    throw new DelegationError("DELEGATION_INTERNAL_ERROR", "共享凭证存储版本不受支持");
  }
  return parsed;
}

function writeState(filePath, state) {
  mkdirSync(dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
  writeFileSync(tempPath, JSON.stringify(state), { mode: 0o600 });
  renameSync(tempPath, filePath);
}

/**
 * 文件版共享凭证存储，用来让两个本地实例证明同一套持久化语义。
 *
 * 生产实现应替换成数据库事务 + 唯一索引；这里用锁文件与原子 rename 保证本地参考
 * 实现不会把半份 JSON 写进共享文件。token 仍只保存 SHA-256 哈希。
 */
export function createSharedDelegationStore(options = {}) {
  if (typeof options.filePath !== "string" || !options.filePath.trim()) {
    invalid("filePath 必须是非空字符串");
  }
  const filePath = options.filePath;
  const now = options.now ?? (() => Date.now());
  const defaultTtlMs = positiveInteger(options.ttlMs ?? DEFAULT_TTL_MS, "ttlMs");
  const maxTtlMs = positiveInteger(options.maxTtlMs ?? DEFAULT_MAX_TTL_MS, "maxTtlMs");
  if (defaultTtlMs > maxTtlMs) invalid("ttlMs 不能大于 maxTtlMs");

  const mutate = (run) => withFileLock(filePath, () => {
    const state = readState(filePath);
    const result = run(state);
    writeState(filePath, state);
    return result;
  });

  const lookup = (state, token) => {
    if (typeof token !== "string" || !token.startsWith(TOKEN_PREFIX)) {
      throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
    }
    const digest = tokenHash(token);
    const record = state.credentials[digest];
    if (!record || !sameHash(record.tokenHash, digest)) {
      throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
    }
    return record;
  };

  const assertActive = (record) => {
    if (record.revokedAt !== null) throw new DelegationError("DELEGATION_REVOKED");
    if (record.expiresAt <= now()) throw new DelegationError("DELEGATION_EXPIRED");
  };

  const issue = (input = {}) => mutate((state) => {
    const userId = requiredString(input.userId, "userId");
    const agentId = requiredString(input.agentId, "agentId");
    const scope = normalizeScope(input.scope);
    const ttlMs = input.ttlMs === undefined ? defaultTtlMs : positiveInteger(input.ttlMs, "ttlMs");
    if (ttlMs > maxTtlMs) invalid(`ttlMs 不能超过 ${maxTtlMs}`);

    const at = now();
    const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
    const record = {
      credentialId: `dcr_${randomBytes(16).toString("base64url")}`,
      delegationId: `del_${randomBytes(16).toString("base64url")}`,
      sessionId: `ses_${randomBytes(16).toString("base64url")}`,
      tokenHash: tokenHash(token),
      userId,
      agentId,
      scope,
      issuedAt: at,
      expiresAt: at + ttlMs,
      revokedAt: null,
    };
    state.credentials[record.tokenHash] = record;
    return { token, ...safeView(record) };
  });

  const introspect = ({ token } = {}) => withFileLock(filePath, () => {
    const state = readState(filePath);
    const record = lookup(state, token);
    assertActive(record);
    return safeView(record);
  });

  const refresh = ({ token, userId } = {}) => mutate((state) => {
    const current = lookup(state, token);
    assertActive(current);
    if (requiredString(userId, "userId") !== current.userId) {
      throw new DelegationError("DELEGATION_BINDING_MISMATCH");
    }

    const at = now();
    const nextToken = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
    const next = {
      ...current,
      credentialId: `dcr_${randomBytes(16).toString("base64url")}`,
      tokenHash: tokenHash(nextToken),
      issuedAt: at,
      revokedAt: null,
    };
    current.revokedAt = at;
    state.credentials[next.tokenHash] = next;
    return { token: nextToken, ...safeView(next) };
  });

  const revoke = ({ token, userId } = {}) => mutate((state) => {
    const record = lookup(state, token);
    assertActive(record);
    if (requiredString(userId, "userId") !== record.userId) {
      throw new DelegationError("DELEGATION_BINDING_MISMATCH");
    }
    record.revokedAt = now();
    return safeView(record);
  });

  return {
    issue,
    introspect,
    refresh,
    revoke,
    size: () => Object.keys(readState(filePath).credentials).length,
  };
}
