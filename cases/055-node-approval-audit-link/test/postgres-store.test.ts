// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { assertDelegationStoreConformance } from "@plingjs/delegation/testing";
import { PGlite } from "@electric-sql/pglite";
import { createPgliteSqlClient, type SqlClient } from "../lib/postgres-client";
import { createPostgresDelegationStore } from "../lib/postgres-store";
import { freshDatabase } from "./helpers";

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function storeHarness() {
  const { db, sql } = await freshDatabase();
  databases.push(db);
  return { db, sql, store: createPostgresDelegationStore({ sql, ttlMs: 60_000 }) };
}

describe("055 · 继承的 Postgres 委托 store", () => {
  it("通过 @plingjs/delegation/testing 的生命周期不变量", async () => {
    const { store } = await storeHarness();
    const report = await assertDelegationStoreConformance(store, {
      expiryTtlMs: 30,
      expiryWaitMs: 80,
    });
    expect(report.ok).toBe(true);
    expect(report.checks.map((check) => check.name)).toEqual(
      expect.arrayContaining([
        "issue:normalizes-scope",
        "refresh:rotates-token-and-preserves-identity",
        "revoke:invalidates-immediately",
        "expiry:fails-closed",
      ]),
    );
  });

  it("refresh 把旧凭证撤销与 rotated outbox 写在同一事务", async () => {
    const { db, store } = await storeHarness();
    const issued = await store.issue({ userId: "u1", agentId: "codex", scope: ["tickets:read"] });
    const next = await store.refresh({ token: issued.token, userId: "u1" });

    const rows = await db.query<{ payload: Record<string, unknown>; dedupe_key: string }>(
      "select payload, dedupe_key from delegation_outbox order by event_id",
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]?.payload).toMatchObject({
      type: "credential_revoked",
      reason: "rotated",
      credentialId: issued.credentialId,
      replacedBy: next.credentialId,
    });
    const serialized = JSON.stringify(rows.rows[0]);
    expect(serialized).not.toContain(issued.token);
    expect(serialized).not.toContain(next.token);
    expect(serialized).not.toContain("token_hash");
  });

  it("revoke 的凭证状态与 outbox 一起提交，且只有一条事件", async () => {
    const { db, store } = await storeHarness();
    const issued = await store.issue({ userId: "u1", agentId: "codex", scope: ["tickets:read"] });
    const revoked = await store.revoke({ token: issued.token, userId: "u1" });

    expect(revoked.revokedAt).toBeTypeOf("number");
    const rows = await db.query<{ payload: Record<string, unknown> }>(
      "select payload from delegation_outbox",
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]?.payload).toMatchObject({ reason: "revoked", credentialId: issued.credentialId });
  });

  it("outbox 写入失败时回滚撤销，凭证仍有效", async () => {
    const { db, sql, store } = await storeHarness();
    const issued = await store.issue({ userId: "u1", agentId: "codex", scope: ["tickets:read"] });
    const broken: SqlClient = {
      query: sql.query,
      withTransaction: (run) =>
        sql.withTransaction((tx) =>
          run({
            query: (statement, params) => {
              if (statement.includes("insert into delegation_outbox")) {
                return Promise.reject(new Error("outbox unavailable"));
              }
              return tx.query(statement, params);
            },
          }),
        ),
    };
    const failingStore = createPostgresDelegationStore({ sql: broken, ttlMs: 60_000 });

    await expect(failingStore.revoke({ token: issued.token, userId: "u1" })).rejects.toThrow(
      /outbox unavailable/,
    );
    await expect(store.introspect({ token: issued.token })).resolves.toMatchObject({
      credentialId: issued.credentialId,
    });
    const rows = await db.query("select * from delegation_outbox");
    expect(rows.rows).toHaveLength(0);
  });
});
