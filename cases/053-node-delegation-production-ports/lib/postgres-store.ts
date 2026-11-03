import {
  DelegationError,
  hashToken,
  randomId,
  randomToken,
  type DelegationCredentialView,
  type DelegationInvalidationEvent,
  type DelegationStore,
  type IssueDelegationInput,
  type IssuedDelegation,
} from "@plingjs/delegation";
import type { SqlClient, SqlExecutor, SqlTransaction } from "./postgres-client";
import { delegationEventDedupeKey, publicDelegationEvent } from "./outbox";

const DEFAULT_TTL_MS = 10 * 60_000;
const DEFAULT_MAX_TTL_MS = 60 * 60_000;
const MAX_SCOPE_ITEMS = 64;
const MAX_SCOPE_LENGTH = 200;

interface CredentialRow {
  credential_id: string;
  delegation_id: string;
  session_id: string;
  user_id: string;
  agent_id: string;
  token_hash: string;
  scope: string[];
  issued_at: string | number;
  expires_at: string | number;
  revoked_at: string | number | null;
  replaced_by: string | null;
}

export interface PostgresDelegationStoreOptions {
  sql: SqlClient;
  now?: () => number;
  ttlMs?: number;
  maxTtlMs?: number;
}

function invalid(message: string): never {
  throw new DelegationError("DELEGATION_INVALID_REQUEST", message);
}

function requiredString(value: unknown, field: string, max = 200): string {
  if (typeof value !== "string" || !value.trim()) invalid(`${field} 必须是非空字符串`);
  const text = value.trim();
  if (text.length > max) invalid(`${field} 不能超过 ${max} 个字符`);
  return text;
}

function positiveInteger(value: unknown, field: string): number {
  if (!Number.isInteger(value) || (value as number) <= 0) invalid(`${field} 必须是正整数`);
  return value as number;
}

function normalizeScope(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length === 0) invalid("scope 必须是非空的字符串数组");
  if (raw.length > MAX_SCOPE_ITEMS) invalid(`scope 最多包含 ${MAX_SCOPE_ITEMS} 项`);
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const id = requiredString(item, "scope 中的能力 id", MAX_SCOPE_LENGTH);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function numberValue(value: string | number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error("Postgres 返回了非法时间值");
  return number;
}

function safeView(row: CredentialRow): DelegationCredentialView {
  return {
    credentialId: row.credential_id,
    delegationId: row.delegation_id,
    sessionId: row.session_id,
    userId: row.user_id,
    agentId: row.agent_id,
    scope: [...row.scope],
    issuedAt: numberValue(row.issued_at),
    expiresAt: numberValue(row.expires_at),
    ...(row.revoked_at === null ? {} : { revokedAt: numberValue(row.revoked_at) }),
  };
}

async function selectForUpdate(tx: SqlTransaction, token: string): Promise<CredentialRow> {
  const tokenHash = await hashToken(token);
  const found = await tx.query<CredentialRow>(
    "select * from delegation_credentials where token_hash = $1 for update",
    [tokenHash],
  );
  const row = found.rows[0];
  if (!row) throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
  return row;
}

async function selectByToken(sql: SqlExecutor, token: unknown): Promise<CredentialRow> {
  if (typeof token !== "string" || !token) throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
  const tokenHash = await hashToken(token);
  const found = await sql.query<CredentialRow>(
    "select * from delegation_credentials where token_hash = $1",
    [tokenHash],
  );
  const row = found.rows[0];
  if (!row) throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
  return row;
}

function assertActive(row: CredentialRow, now: number): void {
  if (row.revoked_at !== null) throw new DelegationError("DELEGATION_REVOKED");
  if (numberValue(row.expires_at) <= now) throw new DelegationError("DELEGATION_EXPIRED");
}

function assertOwner(row: CredentialRow, userId: unknown): void {
  if (requiredString(userId, "userId") !== row.user_id) {
    throw new DelegationError("DELEGATION_BINDING_MISMATCH");
  }
}

async function enqueueEvent(sql: SqlExecutor, event: DelegationInvalidationEvent): Promise<void> {
  const safe = publicDelegationEvent(event);
  if (!safe) throw new Error("拒绝写入非法的委托事件");
  await sql.query(
    `insert into delegation_outbox (dedupe_key, user_id, payload)
     values ($1, $2, $3::jsonb)
     on conflict (dedupe_key) do nothing`,
    [delegationEventDedupeKey(safe), safe.userId, JSON.stringify(safe)],
  );
}

/**
 * Postgres 参考 store。
 *
 * refresh / revoke 的凭证更新与 outbox 行在同一个事务里；token 只存 SHA-256 哈希，
 * 所有查询只返回安全视图。数据库不可用时直接抛错，由 handler 映射成 5xx，绝不返回“看起来成功”。
 */
export function createPostgresDelegationStore(options: PostgresDelegationStoreOptions): DelegationStore {
  const { sql } = options;
  const now = options.now ?? (() => Date.now());
  const defaultTtlMs = positiveInteger(options.ttlMs ?? DEFAULT_TTL_MS, "ttlMs");
  const maxTtlMs = positiveInteger(options.maxTtlMs ?? DEFAULT_MAX_TTL_MS, "maxTtlMs");
  if (defaultTtlMs > maxTtlMs) invalid("ttlMs 不能大于 maxTtlMs");

  const issue = async (input: IssueDelegationInput): Promise<IssuedDelegation> => {
    const userId = requiredString(input?.userId, "userId");
    const agentId = requiredString(input?.agentId, "agentId");
    const scope = normalizeScope(input?.scope);
    const ttlMs = input?.ttlMs === undefined ? defaultTtlMs : positiveInteger(input.ttlMs, "ttlMs");
    if (ttlMs > maxTtlMs) invalid(`ttlMs 不能超过 ${maxTtlMs}`);

    const at = now();
    const token = randomToken();
    const row: CredentialRow = {
      credential_id: randomId("dcr"),
      delegation_id: randomId("del"),
      session_id: randomId("ses"),
      user_id: userId,
      agent_id: agentId,
      token_hash: await hashToken(token),
      scope,
      issued_at: at,
      expires_at: at + ttlMs,
      revoked_at: null,
      replaced_by: null,
    };
    await sql.query(
      `insert into delegation_credentials
         (credential_id, delegation_id, session_id, user_id, agent_id, token_hash, scope, issued_at, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7::text[], $8, $9)`,
      [
        row.credential_id,
        row.delegation_id,
        row.session_id,
        row.user_id,
        row.agent_id,
        row.token_hash,
        row.scope,
        row.issued_at,
        row.expires_at,
      ],
    );
    return { token, ...safeView(row) };
  };

  const introspect = async ({ token }: { token: string }): Promise<DelegationCredentialView> => {
    const row = await selectByToken(sql, token);
    assertActive(row, now());
    return safeView(row);
  };

  const refresh = async ({ token, userId }: { token: string; userId: string }): Promise<IssuedDelegation> => {
    if (typeof token !== "string" || !token) throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
    return sql.withTransaction(async (tx) => {
      const current = await selectForUpdate(tx, token);
      const at = now();
      assertActive(current, at);
      assertOwner(current, userId);

      const nextToken = randomToken();
      const next: CredentialRow = {
        ...current,
        credential_id: randomId("dcr"),
        token_hash: await hashToken(nextToken),
        issued_at: at,
        revoked_at: null,
        replaced_by: null,
      };
      await tx.query(
        `insert into delegation_credentials
           (credential_id, delegation_id, session_id, user_id, agent_id, token_hash, scope, issued_at, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7::text[], $8, $9)`,
        [
          next.credential_id,
          next.delegation_id,
          next.session_id,
          next.user_id,
          next.agent_id,
          next.token_hash,
          next.scope,
          next.issued_at,
          next.expires_at,
        ],
      );
      await tx.query(
        `update delegation_credentials
            set revoked_at = $2, replaced_by = $3
          where credential_id = $1 and revoked_at is null`,
        [current.credential_id, at, next.credential_id],
      );
      await enqueueEvent(tx, {
        type: "credential_revoked",
        reason: "rotated",
        at,
        credentialId: current.credential_id,
        delegationId: current.delegation_id,
        sessionId: current.session_id,
        userId: current.user_id,
        agentId: current.agent_id,
        replacedBy: next.credential_id,
      });
      return { token: nextToken, ...safeView(next) };
    });
  };

  const revoke = async ({ token, userId }: { token: string; userId: string }): Promise<DelegationCredentialView> => {
    if (typeof token !== "string" || !token) throw new DelegationError("DELEGATION_INVALID_CREDENTIAL");
    return sql.withTransaction(async (tx) => {
      const current = await selectForUpdate(tx, token);
      const at = now();
      assertActive(current, at);
      assertOwner(current, userId);
      const updated = await tx.query<CredentialRow>(
        `update delegation_credentials
            set revoked_at = $2
          where credential_id = $1 and revoked_at is null
        returning *`,
        [current.credential_id, at],
      );
      const row = updated.rows[0];
      if (!row) throw new DelegationError("DELEGATION_REVOKED");
      await enqueueEvent(tx, {
        type: "credential_revoked",
        reason: "revoked",
        at,
        credentialId: row.credential_id,
        delegationId: row.delegation_id,
        sessionId: row.session_id,
        userId: row.user_id,
        agentId: row.agent_id,
      });
      return safeView(row);
    });
  };

  return { issue, introspect, refresh, revoke };
}
