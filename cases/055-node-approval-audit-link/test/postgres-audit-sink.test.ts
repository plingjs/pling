// @vitest-environment node
import { createExecutor, createPolicy, createRegistry } from "@plingjs/core";
import { createSurface, type SurfaceAuditEvent } from "@plingjs/surface";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPostgresSurfaceAuditSink } from "../lib/postgres-audit-sink";
import type { SqlExecutor } from "../lib/postgres-client";
import { freshDatabase } from "./helpers";

const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((db) => db.close()));
});

async function auditHarness(options: { sql?: SqlExecutor } = {}) {
  const database = await freshDatabase();
  databases.push(database.db);
  const onError = vi.fn();
  const audit = createPostgresSurfaceAuditSink({
    sql: options.sql ?? database.sql,
    onError,
  });

  const registry = createRegistry();
  registry.bind({
    descriptor: {
      id: "todo.add",
      primitive: "type",
      description: "新增一条待办",
      kind: "write",
      params: {
        type: "object",
        properties: { text: { type: "string", description: "内容" } },
        required: ["text"],
      },
    },
    isAvailable: () => true,
    run: async () => {},
  });
  const executor = createExecutor({ registry, policy: createPolicy(async () => true) });
  const surface = createSurface({
    registry,
    execute: (id, args) => executor.execute(id, args),
    session: {
      agentId: "codex",
      sessionId: "session-audit",
      userId: "user-42",
      expiresAt: Date.now() + 60_000,
      scope: ["todo.add"],
      delegationId: "delegation-7",
    },
    expose: ["todo.add"],
    onAudit: audit.sink,
    onAuditError: audit.onError,
  });

  return { ...database, audit, onError, surface };
}

const invoke = (id: string, text: string) => ({
  protocol: "pling.surface/0.1" as const,
  id,
  method: "invoke" as const,
  capability: "todo.add",
  input: { text },
});

describe("055 · 继承的 Surface 审计落库", () => {
  it("把身份、能力、结果与耗时写成一行，且索引列可查询", async () => {
    const { db, audit, surface } = await auditHarness();
    const out = await surface.handle(invoke("req-audit-1", "买牛奶"));
    await audit.flush();

    expect(out).toMatchObject({ ok: true });
    const rows = await db.query<{
      request_id: string;
      user_id: string;
      agent_id: string;
      session_id: string;
      capability: string;
      outcome: string;
      error_code: string | null;
      duration_ms: number;
      metadata: Record<string, unknown>;
    }>("select request_id, user_id, agent_id, session_id, capability, outcome, error_code, duration_ms, metadata from surface_audit");
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({
      request_id: "req-audit-1",
      user_id: "user-42",
      agent_id: "codex",
      session_id: "session-audit",
      capability: "todo.add",
      outcome: "completed",
      error_code: null,
      metadata: {
        protocol: "pling.surface/0.1",
        method: "invoke",
        delegationId: "delegation-7",
      },
    });
    expect(rows.rows[0]?.duration_ms).toBeTypeOf("number");

    const byRequest = await db.query("select audit_id from surface_audit where request_id = $1", ["req-audit-1"]);
    const bySession = await db.query("select audit_id from surface_audit where session_id = $1", ["session-audit"]);
    const byUser = await db.query("select audit_id from surface_audit where user_id = $1", ["user-42"]);
    expect(byRequest.rows).toHaveLength(1);
    expect(bySession.rows).toHaveLength(1);
    expect(byUser.rows).toHaveLength(1);
  });

  it("输入里的手机号、证件号与 token 不进入审计表", async () => {
    const { db, audit, surface } = await auditHarness();
    const secrets = ["13800001234", "110101199001011234", "bearer-secret-token"];
    await surface.handle(invoke("req-secret", secrets.join(" / ")));
    await audit.flush();

    const rows = await db.query<{ raw: string }>(
      "select row_to_json(surface_audit)::text as raw from surface_audit",
    );
    expect(rows.rows).toHaveLength(1);
    for (const secret of secrets) expect(rows.rows[0]?.raw).not.toContain(secret);
    expect(rows.rows[0]?.raw).not.toContain("input");
  });

  it("审计写入失败时业务仍成功，但错误会交给 onAuditError", async () => {
    const broken: SqlExecutor = {
      query: async () => {
        throw new Error("audit table unavailable");
      },
    };
    const { audit, onError, surface } = await auditHarness({ sql: broken });

    await expect(surface.handle(invoke("req-failure", "买牛奶"))).resolves.toMatchObject({ ok: true });
    await audit.flush();
    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "audit table unavailable" }),
        expect.objectContaining<Partial<SurfaceAuditEvent>>({
          requestId: "req-failure",
          capability: "todo.add",
          outcome: "completed",
        }),
      );
    });
  });

  it("多条事件按顺序串行写入", async () => {
    const { db, audit, surface } = await auditHarness();
    await Promise.all([
      surface.handle(invoke("req-1", "第一条")),
      surface.handle(invoke("req-2", "第二条")),
      surface.handle(invoke("req-3", "第三条")),
    ]);
    await audit.flush();

    const rows = await db.query<{ request_id: string }>(
      "select request_id from surface_audit order by audit_id",
    );
    expect(rows.rows.map((row) => row.request_id)).toEqual(["req-1", "req-2", "req-3"]);
  });
});
