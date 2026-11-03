import {
  RESIDENCY_VERSION,
  type ContinuityChange,
  type ContinuityTaskStatus,
  type ContinuityTaskSummary,
  type LeaseGrant,
  type ResidencyEnvelope,
} from "@plingjs/agent";
import {
  ContinuityBackendError,
  type ContinuityBackend,
  type ContinuityCasInput,
  type ContinuityClaimInput,
  type ContinuityCreateInput,
  type ContinuityReleaseInput,
  type ContinuityRenewInput,
} from "@plingjs/continuity-http";
import type { SqlClient, SqlTransaction } from "./sql";

const DEFAULT_TASK_TTL_MS = 2 * 60 * 60 * 1000;
const DEFAULT_TASK_LIMIT = 20;

interface TaskRow {
  user_id: string;
  session_id: string;
  revision: number | string;
  status: string;
  goal: string | null;
  envelope: ResidencyEnvelope;
  owner_id: string | null;
  lease_id: string | null;
  lease_expires_at: number | string | null;
  updated_at: number | string;
}

export interface PostgresContinuityBackendOptions {
  sql: SqlClient;
  now?: () => number;
  taskTtlMs?: number;
  maxTasks?: number;
  /**
   * 事务提交后的尽力通知。多副本部署可接 Redis / NATS / Postgres NOTIFY；
   * 通知失败不影响已经提交的租约事实，下一次 HTTP renew / CAS 仍会完成校验。
   */
  onChange?: (change: ContinuityChange) => void | Promise<void>;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function numberValue(value: number | string | null): number {
  if (value === null) return 0;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error("continuity Postgres 返回了非法数值");
  return number;
}

function taskTtl(ttlMs: number): number {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new ContinuityBackendError("INVALID_STATE", "租约 TTL 必须是正数");
  }
  return Math.max(1_000, Math.floor(ttlMs));
}

function assertOwnerId(ownerId: string): void {
  if (typeof ownerId !== "string" || !ownerId) {
    throw new ContinuityBackendError("INVALID_STATE", "ownerId 不能为空");
  }
}

function randomLeaseId(): string {
  const random = globalThis.crypto?.randomUUID?.();
  return `lease_${random ?? `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`}`;
}

function newLease(ownerId: string, ttlMs: number, now: number): {
  ownerId: string;
  leaseId: string;
  leaseExpiresAt: number;
} {
  assertOwnerId(ownerId);
  return {
    ownerId,
    leaseId: randomLeaseId(),
    leaseExpiresAt: now + taskTtl(ttlMs),
  };
}

function hasLiveLease(envelope: ResidencyEnvelope | null, at: number): boolean {
  return Boolean(
    envelope?.ownerId &&
      envelope.leaseId &&
      typeof envelope.leaseExpiresAt === "number" &&
      envelope.leaseExpiresAt > at,
  );
}

function assertEnvelope(value: unknown): asserts value is ResidencyEnvelope {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ContinuityBackendError("INVALID_STATE", "检查点必须是对象");
  }
  const candidate = value as Partial<ResidencyEnvelope>;
  if (
    candidate.version !== RESIDENCY_VERSION ||
    typeof candidate.sessionId !== "string" ||
    !candidate.sessionId ||
    typeof candidate.revision !== "number" ||
    !Number.isFinite(candidate.revision) ||
    !Array.isArray(candidate.messages) ||
    !Array.isArray(candidate.events) ||
    typeof candidate.summary !== "string" ||
    (candidate.status !== "active" && candidate.status !== "suspended" && candidate.status !== "done")
  ) {
    throw new ContinuityBackendError("INVALID_STATE", "检查点信封无效或版本不兼容");
  }
}

function rowToEnvelope(row: TaskRow): ResidencyEnvelope {
  assertEnvelope(row.envelope);
  const envelope: ResidencyEnvelope = {
    ...clone(row.envelope),
    version: RESIDENCY_VERSION,
    sessionId: row.session_id,
    revision: numberValue(row.revision),
    status: row.status as ContinuityTaskStatus,
    updatedAt: numberValue(row.updated_at),
  };
  delete envelope.goal;
  delete envelope.ownerId;
  delete envelope.leaseId;
  delete envelope.leaseExpiresAt;
  if (row.goal !== null) envelope.goal = row.goal;
  if (row.owner_id !== null) envelope.ownerId = row.owner_id;
  if (row.lease_id !== null) envelope.leaseId = row.lease_id;
  if (row.lease_expires_at !== null) envelope.leaseExpiresAt = numberValue(row.lease_expires_at);
  return envelope;
}

function summaryOf(envelope: ResidencyEnvelope, at: number): ContinuityTaskSummary {
  return {
    sessionId: envelope.sessionId,
    revision: envelope.revision,
    status: envelope.status,
    ...(envelope.goal ? { goal: envelope.goal } : {}),
    updatedAt: envelope.updatedAt,
    ownerActive: hasLiveLease(envelope, at),
  };
}

function changeOf(
  type: ContinuityChange["type"],
  envelope: ResidencyEnvelope,
  at: number,
): ContinuityChange {
  return {
    type,
    sessionId: envelope.sessionId,
    revision: envelope.revision,
    status: envelope.status,
    ...(envelope.ownerId ? { ownerId: envelope.ownerId } : {}),
    ...(envelope.leaseId ? { leaseId: envelope.leaseId } : {}),
    ...(envelope.leaseExpiresAt ? { leaseExpiresAt: envelope.leaseExpiresAt } : {}),
    at,
  };
}

function grantOf(envelope: ResidencyEnvelope): LeaseGrant {
  if (!envelope.ownerId || !envelope.leaseId || envelope.leaseExpiresAt === undefined) {
    throw new ContinuityBackendError("INVALID_STATE", "任务缺少有效租约");
  }
  return {
    sessionId: envelope.sessionId,
    revision: envelope.revision,
    ownerId: envelope.ownerId,
    leaseId: envelope.leaseId,
    leaseExpiresAt: envelope.leaseExpiresAt,
    envelope: clone(envelope),
  };
}

async function selectForUpdate(
  tx: SqlTransaction,
  userId: string,
  sessionId: string,
): Promise<TaskRow | null> {
  const result = await tx.query<TaskRow>(
    `select * from pling_continuity_tasks
      where user_id = $1 and session_id = $2
      for update`,
    [userId, sessionId],
  );
  return result.rows[0] ?? null;
}

async function writeTask(tx: SqlExecutor, userId: string, envelope: ResidencyEnvelope): Promise<void> {
  await tx.query(
    `update pling_continuity_tasks
        set revision = $3,
            status = $4,
            goal = $5,
            envelope = $6::jsonb,
            owner_id = $7,
            lease_id = $8,
            lease_expires_at = $9,
            updated_at = $10
      where user_id = $1 and session_id = $2`,
    [
      userId,
      envelope.sessionId,
      envelope.revision,
      envelope.status,
      envelope.goal ?? null,
      JSON.stringify(envelope),
      envelope.ownerId ?? null,
      envelope.leaseId ?? null,
      envelope.leaseExpiresAt ?? null,
      envelope.updatedAt,
    ],
  );
}

/** `SqlExecutor` 与 `SqlTransaction` 只差事务能力；写入语句两者都能用。 */
interface SqlExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<{ rows: T[] }>;
}

/**
 * Postgres 事务版 `ContinuityBackend`。
 *
 * `claim / renew / release / compareAndSwap / remove` 都在一个事务里先 `SELECT ... FOR UPDATE`
 * 再写；create 用单条 upsert 的 `where` 条件解决并发新建。服务端时间由 `now` 注入，
 * 多副本部署应保证服务器时钟同步，或替换成数据库统一时钟。
 */
export function createPostgresContinuityBackend(
  options: PostgresContinuityBackendOptions,
): ContinuityBackend {
  const { sql } = options;
  const now = options.now ?? (() => Date.now());
  const taskTtlMs = taskTtl(options.taskTtlMs ?? DEFAULT_TASK_TTL_MS);
  const maxTasks = Number.isFinite(options.maxTasks)
    ? Math.max(1, Math.floor(options.maxTasks as number))
    : DEFAULT_TASK_LIMIT;
  const listeners = new Map<string, Set<(change: ContinuityChange) => void>>();

  const emit = (userId: string, type: ContinuityChange["type"], envelope: ResidencyEnvelope): void => {
    const change = changeOf(type, envelope, now());
    for (const listener of listeners.get(userId) ?? []) {
      try {
        listener(change);
      } catch {
        // 一个本地订阅者不能影响已经提交的事务。
      }
    }
    if (options.onChange) {
      try {
        const pending = options.onChange(change);
        if (pending && typeof pending.catch === "function") pending.catch(() => {});
      } catch {
        // 事件总线是加速器，不是事实来源。
      }
    }
  };

  const fresh = (row: TaskRow | null): TaskRow | null => {
    if (!row) return null;
    return now() - numberValue(row.updated_at) >= 0 &&
      now() - numberValue(row.updated_at) <= taskTtlMs
      ? row
      : null;
  };

  const assertOwner = (
    row: TaskRow | null,
    input: { ownerId: string; leaseId: string },
    at: number,
  ): ResidencyEnvelope => {
    if (!row) throw new ContinuityBackendError("NOT_FOUND", "任务不存在或已过期");
    const envelope = rowToEnvelope(row);
    if (envelope.ownerId !== input.ownerId || envelope.leaseId !== input.leaseId) {
      throw new ContinuityBackendError("OWNER_MISMATCH", "当前上下文不是这个任务的执行 owner");
    }
    if (!hasLiveLease(envelope, at)) {
      throw new ContinuityBackendError("LEASE_EXPIRED", "任务租约已过期，请重新接管");
    }
    return envelope;
  };

  return {
    async list(userId: string): Promise<ContinuityTaskSummary[]> {
      const at = now();
      const result = await sql.query<TaskRow>(
        `select * from pling_continuity_tasks
          where user_id = $1 and updated_at >= $2
          order by updated_at desc
          limit $3`,
        [userId, at - taskTtlMs, maxTasks],
      );
      return result.rows.map((row) => summaryOf(rowToEnvelope(row), at));
    },

    async read(userId: string, sessionId: string): Promise<ResidencyEnvelope | null> {
      const result = await sql.query<TaskRow>(
        `select * from pling_continuity_tasks
          where user_id = $1 and session_id = $2 and updated_at >= $3`,
        [userId, sessionId, now() - taskTtlMs],
      );
      const row = result.rows[0];
      return row ? rowToEnvelope(row) : null;
    },

    async create(userId: string, input: ContinuityCreateInput): Promise<LeaseGrant> {
      assertEnvelope(input?.envelope);
      const at = now();
      const lease = newLease(input.ownerId, input.ttlMs, at);
      const envelope: ResidencyEnvelope = {
        ...clone(input.envelope),
        version: RESIDENCY_VERSION,
        revision: 1,
        status: "active",
        ...lease,
        updatedAt: at,
      };
      const result = await sql.query<TaskRow>(
        `insert into pling_continuity_tasks
           (user_id, session_id, revision, status, goal, envelope, owner_id, lease_id, lease_expires_at, updated_at)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)
         on conflict (user_id, session_id) do update
           set revision = excluded.revision,
               status = excluded.status,
               goal = excluded.goal,
               envelope = excluded.envelope,
               owner_id = excluded.owner_id,
               lease_id = excluded.lease_id,
               lease_expires_at = excluded.lease_expires_at,
               updated_at = excluded.updated_at
           where pling_continuity_tasks.updated_at < $11
         returning *`,
        [
          userId,
          envelope.sessionId,
          envelope.revision,
          envelope.status,
          envelope.goal ?? null,
          JSON.stringify(envelope),
          lease.ownerId,
          lease.leaseId,
          lease.leaseExpiresAt,
          at,
          at - taskTtlMs,
        ],
      );
      const row = result.rows[0];
      if (!row) throw new ContinuityBackendError("TASK_EXISTS", "同名任务已经存在");
      const saved = rowToEnvelope(row);
      emit(userId, "lease", saved);
      return grantOf(saved);
    },

    async claim(userId: string, sessionId: string, input: ContinuityClaimInput): Promise<LeaseGrant> {
      const grant = await sql.withTransaction(async (tx) => {
        const current = fresh(await selectForUpdate(tx, userId, sessionId));
        if (!current) throw new ContinuityBackendError("NOT_FOUND", "任务不存在或已过期");
        const envelope = rowToEnvelope(current);
        if (envelope.status === "done") {
          throw new ContinuityBackendError("LEASE_REVOKED", "已完成的任务不能再接管");
        }
        if (envelope.revision !== input.expectedRevision) {
          throw new ContinuityBackendError("REVISION_CONFLICT", "任务版本已变化，请重新读取");
        }
        const at = now();
        if (hasLiveLease(envelope, at) && envelope.ownerId !== input.ownerId && !input.preempt) {
          throw new ContinuityBackendError("LEASE_HELD", "任务正在另一个上下文执行");
        }
        const next: ResidencyEnvelope = {
          ...envelope,
          revision: envelope.revision + 1,
          status: "active",
          ...newLease(input.ownerId, input.ttlMs, at),
          updatedAt: at,
        };
        await writeTask(tx, userId, next);
        return grantOf(next);
      });
      emit(userId, "lease", grant.envelope);
      return grant;
    },

    async renew(userId: string, sessionId: string, input: ContinuityRenewInput): Promise<LeaseGrant> {
      const grant = await sql.withTransaction(async (tx) => {
        const current = fresh(await selectForUpdate(tx, userId, sessionId));
        const envelope = assertOwner(current, input, now());
        const next: ResidencyEnvelope = {
          ...envelope,
          leaseExpiresAt: now() + taskTtl(input.ttlMs),
        };
        await writeTask(tx, userId, next);
        return grantOf(next);
      });
      emit(userId, "lease", grant.envelope);
      return grant;
    },

    async release(userId: string, sessionId: string, input: ContinuityReleaseInput): Promise<boolean> {
      const result = await sql.withTransaction(async (tx) => {
        const current = await selectForUpdate(tx, userId, sessionId);
        if (!current) return { released: false as const };
        const envelope = rowToEnvelope(current);
        if (envelope.ownerId !== input.ownerId || envelope.leaseId !== input.leaseId) {
          return { released: false as const };
        }
        const next: ResidencyEnvelope = {
          ...envelope,
          revision: envelope.revision + 1,
          status: envelope.status === "done" ? "done" : "suspended",
          updatedAt: now(),
        };
        delete next.ownerId;
        delete next.leaseId;
        delete next.leaseExpiresAt;
        await writeTask(tx, userId, next);
        return { released: true as const, envelope: next };
      });
      if (result.envelope) emit(userId, "lease", result.envelope);
      return result.released;
    },

    async compareAndSwap(
      userId: string,
      sessionId: string,
      input: ContinuityCasInput,
    ): Promise<ResidencyEnvelope> {
      const saved = await sql.withTransaction(async (tx) => {
        const current = fresh(await selectForUpdate(tx, userId, sessionId));
        const envelope = assertOwner(current, input, now());
        if (envelope.revision !== input.expectedRevision) {
          throw new ContinuityBackendError("REVISION_CONFLICT", "任务版本已变化，请重新读取");
        }
        assertEnvelope(input.next);
        const next: ResidencyEnvelope = {
          ...clone(input.next),
          version: RESIDENCY_VERSION,
          sessionId,
          revision: envelope.revision + 1,
          ownerId: envelope.ownerId,
          leaseId: envelope.leaseId,
          leaseExpiresAt: envelope.leaseExpiresAt,
          updatedAt: now(),
        };
        await writeTask(tx, userId, next);
        return next;
      });
      emit(userId, "checkpoint", saved);
      return saved;
    },

    async remove(userId: string, sessionId: string, input: ContinuityReleaseInput): Promise<boolean> {
      const removed = await sql.withTransaction(async (tx) => {
        const current = await selectForUpdate(tx, userId, sessionId);
        if (!current) return { removed: false as const };
        const envelope = rowToEnvelope(current);
        if (envelope.ownerId !== input.ownerId || envelope.leaseId !== input.leaseId) {
          throw new ContinuityBackendError("OWNER_MISMATCH", "只有当前 owner 可以清除任务");
        }
        await tx.query(
          "delete from pling_continuity_tasks where user_id = $1 and session_id = $2",
          [userId, sessionId],
        );
        return { removed: true as const, envelope };
      });
      if (removed.envelope) emit(userId, "cleared", removed.envelope);
      return removed.removed;
    },

    subscribe(userId: string, listener: (change: ContinuityChange) => void): () => void {
      let bucket = listeners.get(userId);
      if (!bucket) {
        bucket = new Set();
        listeners.set(userId, bucket);
      }
      bucket.add(listener);
      return () => {
        bucket?.delete(listener);
        if (bucket && !bucket.size) listeners.delete(userId);
      };
    },
  };
}
