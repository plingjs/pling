// @vitest-environment node
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createExecutor, createPolicy, createRegistry } from "@plingjs/core";
import { createSurface, SURFACE_PROTOCOL } from "@plingjs/surface";
import { assertDelegationStoreConformance } from "@plingjs/delegation/testing";
import IORedis from "ioredis";
import pg from "pg";
import { createPgSqlClient } from "../lib/postgres-client";
import { createPostgresDelegationStore } from "../lib/postgres-store";
import { createPostgresOutboxEventBus } from "../lib/postgres-event-bus";
import { createRedisRateLimiter, createRedisReplayGuard } from "../lib/redis-guards";

const POSTGRES_URL = process.env.PLING_TEST_POSTGRES_URL?.trim();
const REDIS_URL = process.env.PLING_TEST_REDIS_URL?.trim();
const enabled = Boolean(POSTGRES_URL && REDIS_URL);
const schema = readFileSync(
  fileURLToPath(new URL("../../../docs/production/postgres-schema.sql", import.meta.url)),
  "utf8",
);

const pool = enabled ? new pg.Pool({ connectionString: POSTGRES_URL }) : null;
const redis = enabled ? new IORedis(REDIS_URL) : null;

async function resetPostgres() {
  if (!pool) return;
  await pool.query("drop table if exists approval_receipts cascade");
  await pool.query("drop table if exists approval_challenges cascade");
  await pool.query("drop table if exists surface_rate_limits cascade");
  await pool.query("drop table if exists surface_replay_keys cascade");
  await pool.query("drop table if exists surface_audit cascade");
  await pool.query("drop table if exists delegation_outbox cascade");
  await pool.query("drop table if exists delegation_credentials cascade");
  await pool.query(schema);
}

function redisEvalClient(client) {
  return {
    eval: (script, { keys, args }) => client.eval(script, keys.length, ...keys, ...args),
  };
}

function request(id, method, extra = {}) {
  return { protocol: SURFACE_PROTOCOL, id, method, ...extra };
}

function surfaceFactory(shared, session, maxRequests = 10, namespace = randomUUID()) {
  const registry = createRegistry();
  registry.bind({
    descriptor: { id: "todo.add", primitive: "type", description: "新增待办", kind: "write" },
    isAvailable: () => true,
    run: async () => {},
  });
  const executor = createExecutor({ registry, policy: createPolicy(async () => true) });
  return createSurface({
    registry,
    execute: (id, args) => executor.execute(id, args),
    session,
    rateLimit: {
      maxRequests,
      windowMs: 60_000,
      limiter: createRedisRateLimiter({ client: shared, keyPrefix: `test:rl:${namespace}` }),
    },
    replay: {
      windowMs: 60_000,
      guard: createRedisReplayGuard({ client: shared, keyPrefix: `test:replay:${namespace}` }),
    },
  });
}

beforeAll(async () => {
  if (!enabled) return;
  await resetPostgres();
});

afterAll(async () => {
  await pool?.end().catch(() => {});
  redis?.disconnect();
});

describe.skipIf(!enabled)("053 · 真实 Postgres + Redis 集成", () => {
  it("Postgres store 通过一致性套件，并发 refresh 只有一个成功", async () => {
    if (!pool) throw new Error("missing pool");
    const sql = createPgSqlClient(pool);
    const store = createPostgresDelegationStore({ sql, ttlMs: 60_000 });
    await assertDelegationStoreConformance(store, {
      expiryTtlMs: 30,
      expiryWaitMs: 80,
    });

    const issued = await store.issue({ userId: `u-${randomUUID()}`, agentId: "codex", scope: ["tickets:read"] });
    const results = await Promise.allSettled([
      store.refresh({ token: issued.token, userId: issued.userId }),
      store.refresh({ token: issued.token, userId: issued.userId }),
    ]);
    expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((item) => item.status === "rejected")).toHaveLength(1);
  });

  it("两个 outbox 消费者都收到 A 撤销事件", async () => {
    if (!pool) throw new Error("missing pool");
    const sql = createPgSqlClient(pool);
    const store = createPostgresDelegationStore({ sql, ttlMs: 60_000 });
    const a = createPostgresOutboxEventBus({ sql, pollMs: 0 });
    const b = createPostgresOutboxEventBus({ sql, pollMs: 0 });
    await Promise.all([a.ready(), b.ready()]);
    const gotA = [];
    const gotB = [];
    const userId = `u-${randomUUID()}`;
    a.subscribe(userId, (event) => gotA.push(event));
    b.subscribe(userId, (event) => gotB.push(event));
    const issued = await store.issue({ userId, agentId: "codex", scope: ["tickets:read"] });
    await store.revoke({ token: issued.token, userId });
    await Promise.all([a.flush(), b.flush()]);
    expect(gotA).toHaveLength(1);
    expect(gotB).toHaveLength(1);
    a.close();
    b.close();
  });

  it("两个 Surface 共享 Redis 限流与重放窗口", async () => {
    if (!redis) throw new Error("missing redis");
    const shared = redisEvalClient(redis);
    const session = {
      agentId: "codex",
      sessionId: `ses-${randomUUID()}`,
      userId: `u-${randomUUID()}`,
      expiresAt: Date.now() + 60_000,
      scope: ["todo.add"],
    };
    const namespace = randomUUID();
    const a = surfaceFactory(shared, session, 10, namespace);
    const b = surfaceFactory(shared, session, 10, namespace);

    const invoke = request(`req-${randomUUID()}`, "invoke", {
      capability: "todo.add",
      input: { text: "买牛奶" },
    });
    expect(await a.handle(invoke)).toMatchObject({ ok: true });
    expect(await b.handle(invoke)).toMatchObject({ ok: false, error: { code: "REPLAY_DETECTED" } });

    const limitedSession = { ...session, sessionId: `ses-${randomUUID()}` };
    const limitedNamespace = randomUUID();
    const c = surfaceFactory(shared, limitedSession, 1, limitedNamespace);
    const d = surfaceFactory(shared, limitedSession, 1, limitedNamespace);
    expect(await c.handle(request("rate-a", "describe"))).toMatchObject({ ok: true });
    expect(await d.handle(request("rate-b", "describe"))).toMatchObject({
      ok: false,
      error: { code: "RATE_LIMITED" },
    });
  });
});
