// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createPostgresDelegationStore } from "../lib/postgres-store";
import { createPostgresOutboxEventBus } from "../lib/postgres-event-bus";
import { freshDatabase } from "./helpers";

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function harness() {
  const { db, sql } = await freshDatabase();
  databases.push(db);
  const store = createPostgresDelegationStore({ sql, ttlMs: 60_000 });
  const a = createPostgresOutboxEventBus({ sql, pollMs: 0 });
  const b = createPostgresOutboxEventBus({ sql, pollMs: 0 });
  await Promise.all([a.ready(), b.ready()]);
  return { db, store, a, b };
}

describe("055 · 继承的 Postgres outbox 事件总线", () => {
  it("两个实例各自从游标消费同一条撤销事件", async () => {
    const { store, a, b } = await harness();
    const gotA: unknown[] = [];
    const gotB: unknown[] = [];
    a.subscribe("u1", (event) => gotA.push(event));
    b.subscribe("u1", (event) => gotB.push(event));

    const issued = await store.issue({ userId: "u1", agentId: "codex", scope: ["tickets:read"] });
    await store.revoke({ token: issued.token, userId: "u1" });
    await Promise.all([a.flush(), b.flush()]);

    expect(gotA).toHaveLength(1);
    expect(gotB).toHaveLength(1);
    expect(gotA[0]).toMatchObject({ credentialId: issued.credentialId, reason: "revoked" });
    expect(gotB[0]).toMatchObject({ credentialId: issued.credentialId, reason: "revoked" });
  });

  it("handler 的 publish 与 store 使用同一 dedupeKey，不会重复入队", async () => {
    const { db, store, a } = await harness();
    const issued = await store.issue({ userId: "u1", agentId: "codex", scope: ["tickets:read"] });
    const revoked = await store.revoke({ token: issued.token, userId: "u1" });

    await a.publish({
      type: "credential_revoked",
      reason: "revoked",
      at: revoked.revokedAt ?? Date.now(),
      credentialId: revoked.credentialId,
      delegationId: revoked.delegationId,
      sessionId: revoked.sessionId,
      userId: revoked.userId,
      agentId: revoked.agentId,
    });

    const rows = await db.query("select * from delegation_outbox");
    expect(rows.rows).toHaveLength(1);
  });

  it("按 userId 隔离，并丢弃事件里的未知字段", async () => {
    const { a } = await harness();
    const got: unknown[] = [];
    a.subscribe("u1", (event) => got.push(event));

    await a.publish({
      type: "credential_revoked",
      reason: "revoked",
      at: Date.now(),
      credentialId: "dcr_1",
      delegationId: "del_1",
      sessionId: "ses_1",
      userId: "u2",
      agentId: "codex",
    });
    await a.flush();
    expect(got).toHaveLength(0);

    await a.publish({
      type: "credential_revoked",
      reason: "revoked",
      at: Date.now(),
      credentialId: "dcr_2",
      delegationId: "del_2",
      sessionId: "ses_2",
      userId: "u1",
      agentId: "codex",
      token: "plg_dlg_should_not_escape",
      secret: "hidden",
    } as never);
    await a.flush();
    expect(got).toHaveLength(1);
    expect(JSON.stringify(got)).not.toContain("plg_dlg_");
    expect(got[0]).not.toHaveProperty("secret");
  });
});
