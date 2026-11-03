import { afterEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { ContinuityChange } from "@plingjs/agent";
import { assertContinuityBackendConformance } from "@plingjs/continuity-http/testing";
import { createPostgresContinuityBackend } from "../lib/postgres-backend";
import type { SqlClient } from "../lib/sql";
import { envelope, errorCode, fakeClock, freshDatabase } from "./helpers";

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function database(): Promise<{ db: PGlite; sql: SqlClient }> {
  const fresh = await freshDatabase();
  databases.push(fresh.db);
  return fresh;
}

describe("070 · Postgres ContinuityBackend", () => {
  it("通过跨设备后端一致性契约", async () => {
    const { sql } = await database();
    const clock = fakeClock();
    const backend = createPostgresContinuityBackend({ sql, now: clock.now });

    const report = await assertContinuityBackendConformance(backend, {
      expiryTtlMs: 1_100,
      advanceTime: () => clock.advance(1_200),
    });

    expect(report.ok).toBe(true);
    expect(report.checks.map((check) => check.name)).toEqual(
      expect.arrayContaining([
        "create:isolates-users",
        "create:rejects-live-duplicate",
        "claim:blocks-live-owner-without-preempt",
        "claim:preempt-revokes-old-owner",
        "cas:rejects-stale-revision",
        "release:clears-owner-and-allows-reclaim",
        "lease:expired-fails-closed",
      ]),
    );
  });

  it("并发创建同名任务只允许一个成功，另一个得到 TASK_EXISTS", async () => {
    const { sql } = await database();
    const clock = fakeClock();
    const backend = createPostgresContinuityBackend({ sql, now: clock.now });
    const sessionId = "task_concurrent_create";

    const results = await Promise.allSettled([
      backend.create("user-a", { envelope: envelope(sessionId), ownerId: "owner-a", ttlMs: 30_000 }),
      backend.create("user-a", { envelope: envelope(sessionId), ownerId: "owner-b", ttlMs: 30_000 }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.status === "rejected" ? errorCode(rejected.reason) : null).toBe("TASK_EXISTS");
  });

  it("并发 preempt 在行锁后只有一个拿到新 revision，另一个是 REVISION_CONFLICT", async () => {
    const { sql } = await database();
    const clock = fakeClock();
    const backend = createPostgresContinuityBackend({ sql, now: clock.now });
    const sessionId = "task_concurrent_claim";
    const created = await backend.create("user-a", {
      envelope: envelope(sessionId),
      ownerId: "owner-a",
      ttlMs: 30_000,
    });

    const results = await Promise.allSettled([
      backend.claim("user-a", sessionId, {
        expectedRevision: created.revision,
        ownerId: "owner-b",
        ttlMs: 30_000,
        preempt: true,
      }),
      backend.claim("user-a", sessionId, {
        expectedRevision: created.revision,
        ownerId: "owner-c",
        ttlMs: 30_000,
        preempt: true,
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    expect(fulfilled).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.status === "rejected" ? errorCode(rejected.reason) : null).toBe(
      "REVISION_CONFLICT",
    );
    expect((await backend.read("user-a", sessionId))?.revision).toBe(created.revision + 1);
  });

  it("两个 backend 实例共用同一个 Postgres，数据与 owner 裁决不落在进程内 Map", async () => {
    const { sql } = await database();
    const clock = fakeClock();
    const left = createPostgresContinuityBackend({ sql, now: clock.now });
    const right = createPostgresContinuityBackend({ sql, now: clock.now });
    const sessionId = "task_shared_database";

    const created = await left.create("user-a", {
      envelope: envelope(sessionId, { goal: "继续审批", message: "只在检查点里的正文" }),
      ownerId: "device-left",
      ttlMs: 30_000,
    });

    await expect(right.read("user-a", sessionId)).resolves.toMatchObject({
      goal: "继续审批",
      revision: created.revision,
    });
    expect((await right.list("user-a")).map((task) => task.sessionId)).toContain(sessionId);

    await right.claim("user-a", sessionId, {
      expectedRevision: created.revision,
      ownerId: "device-right",
      ttlMs: 30_000,
      preempt: true,
    });
    await expect(
      left.renew("user-a", sessionId, {
        ownerId: "device-left",
        leaseId: created.leaseId,
        ttlMs: 30_000,
      }),
    ).rejects.toMatchObject({ code: "OWNER_MISMATCH" });
  });

  it("stale CAS 不覆盖已经提交的新检查点", async () => {
    const { sql } = await database();
    const clock = fakeClock();
    const backend = createPostgresContinuityBackend({ sql, now: clock.now });
    const sessionId = "task_cas_order";
    const created = await backend.create("user-a", {
      envelope: envelope(sessionId),
      ownerId: "owner-a",
      ttlMs: 30_000,
    });
    const claimed = await backend.claim("user-a", sessionId, {
      expectedRevision: created.revision,
      ownerId: "owner-b",
      ttlMs: 30_000,
      preempt: true,
    });
    const first = await backend.compareAndSwap("user-a", sessionId, {
      expectedRevision: claimed.revision,
      ownerId: claimed.ownerId,
      leaseId: claimed.leaseId,
      next: envelope(sessionId, { summary: "first write" }),
    });

    await expect(
      backend.compareAndSwap("user-a", sessionId, {
        expectedRevision: claimed.revision,
        ownerId: claimed.ownerId,
        leaseId: claimed.leaseId,
        next: envelope(sessionId, { summary: "stale write" }),
      }),
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" });

    await expect(backend.read("user-a", sessionId)).resolves.toMatchObject({
      summary: "first write",
      revision: first.revision,
    });
  });

  it("onChange 只携带元数据，不泄露 summary / 消息正文", async () => {
    const { sql } = await database();
    const clock = fakeClock();
    const changes: ContinuityChange[] = [];
    const backend = createPostgresContinuityBackend({
      sql,
      now: clock.now,
      onChange: (change) => {
        changes.push(change);
      },
    });
    const sessionId = "task_metadata_only";
    const created = await backend.create("user-a", {
      envelope: envelope(sessionId, {
        summary: "敏感摘要不应广播",
        message: "用户正文不应广播",
      }),
      ownerId: "owner-a",
      ttlMs: 30_000,
    });

    await backend.renew("user-a", sessionId, {
      ownerId: created.ownerId,
      leaseId: created.leaseId,
      ttlMs: 30_000,
    });

    expect(changes.length).toBeGreaterThanOrEqual(2);
    expect(changes[0]).toMatchObject({ type: "lease", sessionId, ownerId: "owner-a" });
    const serialized = JSON.stringify(changes);
    expect(serialized).not.toContain("敏感摘要不应广播");
    expect(serialized).not.toContain("用户正文不应广播");
    expect(serialized).not.toContain("summary");
    expect(serialized).not.toContain("messages");
  });

  it("release 清空 owner 字段后，另一 owner 可直接重新认领", async () => {
    const { db, sql } = await database();
    const clock = fakeClock();
    const backend = createPostgresContinuityBackend({ sql, now: clock.now });
    const sessionId = "task_release_reclaim";
    const created = await backend.create("user-a", {
      envelope: envelope(sessionId),
      ownerId: "owner-a",
      ttlMs: 30_000,
    });

    await expect(backend.release("user-a", sessionId, {
      ownerId: created.ownerId,
      leaseId: created.leaseId,
    })).resolves.toBe(true);

    const row = await db.query<{
      owner_id: string | null;
      lease_id: string | null;
      lease_expires_at: string | null;
    }>("select owner_id, lease_id, lease_expires_at from pling_continuity_tasks where session_id = $1", [
      sessionId,
    ]);
    expect(row.rows[0]).toEqual({ owner_id: null, lease_id: null, lease_expires_at: null });

    const task = await backend.read("user-a", sessionId);
    expect(task?.status).toBe("suspended");
    await expect(
      backend.claim("user-a", sessionId, {
        expectedRevision: task!.revision,
        ownerId: "owner-b",
        ttlMs: 30_000,
      }),
    ).resolves.toMatchObject({ ownerId: "owner-b" });
  });
});
