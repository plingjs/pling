// @vitest-environment node
import { createExecutor, createPolicy, createRegistry } from "@plingjs/core";
import { createSurface } from "@plingjs/surface";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPostgresApprovalEvidenceLookup,
  withApprovalEvidence,
} from "../lib/postgres-approval-link";
import { createPostgresSurfaceAuditSink } from "../lib/postgres-audit-sink";
import type { SqlClient } from "../lib/postgres-client";
import { freshDatabase } from "./helpers";

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

const request = (id: string) => ({
  protocol: "pling.surface/0.1" as const,
  id,
  method: "invoke" as const,
  capability: "todo.add",
  input: { text: "买牛奶" },
});

async function approvalAuditHarness(options: { wrapSql?: (sql: SqlClient) => SqlClient } = {}) {
  const database = await freshDatabase();
  databases.push(database.db);
  const sql = options.wrapSql ? options.wrapSql(database.sql) : database.sql;
  const onLinkError = vi.fn();
  const audit = createPostgresSurfaceAuditSink({ sql });
  const lookup = createPostgresApprovalEvidenceLookup({ sql });

  const registry = createRegistry();
  registry.bind({
    descriptor: {
      id: "todo.add",
      primitive: "type",
      description: "新增一条待办",
      kind: "write",
    },
    isAvailable: () => true,
    run: async () => {},
  });
  const executor = createExecutor({ registry, policy: createPolicy(async () => true) });
  const execute = withApprovalEvidence(
    (id, args, context) => executor.execute(id, args),
    lookup,
    { onError: onLinkError },
  );
  const surface = createSurface({
    registry,
    execute,
    session: {
      agentId: "codex",
      sessionId: "session-approval",
      userId: "user-42",
      expiresAt: Date.now() + 60_000,
      scope: ["todo.add"],
    },
    expose: ["todo.add"],
    onAudit: audit.sink,
    onAuditError: audit.onError,
  });

  return { ...database, sql, audit, onLinkError, surface };
}

async function insertConsumedChallenge(
  sql: SqlClient,
  values: {
    challengeId: string;
    requestId: string;
    capability?: string;
    recordId?: string | null;
    userId?: string;
    agentId?: string;
    sessionId?: string;
  },
): Promise<void> {
  const now = Date.now();
  await sql.query(
    `insert into approval_challenges (
      challenge_id, challenge_hash, request_id, capability, record_id, args_hash,
      user_id, agent_id, session_id, expires_at, consumed_at
    ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      values.challengeId,
      "a".repeat(64),
      values.requestId,
      values.capability ?? "todo.add",
      values.recordId ?? null,
      "b".repeat(64),
      values.userId ?? "user-42",
      values.agentId ?? "codex",
      values.sessionId ?? "session-approval",
      now + 60_000,
      now,
    ],
  );
}

describe("055 · 审批与审计关联", () => {
  it("按 requestId 与完整绑定找到已消费挑战，写入 approval_id 且不透传给 Agent", async () => {
    const { db, sql, audit, surface } = await approvalAuditHarness();
    await insertConsumedChallenge(sql, {
      challengeId: "apc_approval_public_1",
      requestId: "req-approved",
    });

    const out = await surface.handle(request("req-approved"));
    await audit.flush();

    expect(out).toMatchObject({ ok: true });
    expect(JSON.stringify(out)).not.toContain("apc_approval_public_1");
    const rows = await db.query<{ approval_id: string | null }>(
      "select approval_id from surface_audit where request_id = $1",
      ["req-approved"],
    );
    expect(rows.rows).toEqual([{ approval_id: "apc_approval_public_1" }]);
  });

  it("绑定不一致时不误关联：审计仍写入，approval_id 为空", async () => {
    const { db, sql, audit, surface } = await approvalAuditHarness();
    await insertConsumedChallenge(sql, {
      challengeId: "apc_wrong_session",
      requestId: "req-mismatch",
      sessionId: "another-session",
    });

    await surface.handle(request("req-mismatch"));
    await audit.flush();

    const rows = await db.query<{ approval_id: string | null }>(
      "select approval_id from surface_audit where request_id = $1",
      ["req-mismatch"],
    );
    expect(rows.rows).toEqual([{ approval_id: null }]);
  });

  it("审批关联查询失败不影响业务与审计写入，并上报 onError", async () => {
    const { db, audit, onLinkError, surface } = await approvalAuditHarness({
      wrapSql: (sql) => ({
        query: (statement, params) => {
          if (statement.includes("from approval_challenges")) {
            return Promise.reject(new Error("approval lookup unavailable"));
          }
          return sql.query(statement, params);
        },
        withTransaction: sql.withTransaction,
      }),
    });

    const out = await surface.handle(request("req-lookup-fails"));
    await audit.flush();
    await vi.waitFor(() => {
      expect(onLinkError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "approval lookup unavailable" }),
        expect.objectContaining({ requestId: "req-lookup-fails", capability: "todo.add" }),
      );
    });

    expect(out).toMatchObject({ ok: true });
    const rows = await db.query<{ approval_id: string | null; outcome: string }>(
      "select approval_id, outcome from surface_audit where request_id = $1",
      ["req-lookup-fails"],
    );
    expect(rows.rows).toEqual([{ approval_id: null, outcome: "completed" }]);
  });
});
