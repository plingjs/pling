import { createExecutor, createPolicy, createRegistry } from "@plingjs/core";
import { createSurface, SURFACE_PROTOCOL, type SurfaceSession } from "@plingjs/surface";
import { describe, expect, it } from "vitest";
import { createRedisRateLimiter, createRedisReplayGuard } from "../lib/redis-guards";
import { createFakeRedisEval, fakeRedisClock } from "./helpers";

const session: SurfaceSession = {
  agentId: "codex",
  sessionId: "session-a",
  userId: "user-1",
  expiresAt: Date.now() + 60_000,
  scope: ["todo.add", "todo.view"],
};

function surfaceWith(
  shared: { eval: ReturnType<typeof createFakeRedisEval>["eval"] },
  maxRequests = 10,
) {
  const registry = createRegistry();
  const add = async () => {};
  const view = async () => {};
  registry.bind({
    descriptor: { id: "todo.add", primitive: "type", description: "新增待办", kind: "write" },
    isAvailable: () => true,
    run: add,
  });
  registry.bind({
    descriptor: { id: "todo.view", primitive: "click", description: "查看待办", kind: "read" },
    isAvailable: () => true,
    run: view,
  });
  const executor = createExecutor({ registry, policy: createPolicy(async () => true) });
  return createSurface({
    registry,
    execute: (id, args) => executor.execute(id, args),
    session,
    rateLimit: {
      maxRequests,
      windowMs: 60_000,
      limiter: createRedisRateLimiter({ client: shared, keyPrefix: "test:rl" }),
    },
    replay: {
      windowMs: 60_000,
      guard: createRedisReplayGuard({ client: shared, keyPrefix: "test:replay" }),
    },
  });
}

const request = (id: string, method: "describe" | "invoke", extra: Record<string, unknown> = {}) => ({
  protocol: SURFACE_PROTOCOL,
  id,
  method,
  ...extra,
});

describe("054 · 继承的 Redis 闸门适配器", () => {
  it("限流使用固定窗口，key 不含原始身份", async () => {
    const clock = fakeRedisClock(1_000_000);
    const redis = createFakeRedisEval(clock);
    const limiter = createRedisRateLimiter({ client: redis, keyPrefix: "test:rl" });

    await expect(
      limiter.consume({ session, maxRequests: 1, windowMs: 60_000, now: clock.now() }),
    ).resolves.toEqual({ allowed: true });
    const denied = await limiter.consume({ session, maxRequests: 1, windowMs: 60_000, now: clock.now() });
    expect(denied).toMatchObject({ allowed: false });
    expect(denied.allowed ? 0 : denied.retryAfterMs).toBeGreaterThan(0);

    const key = redis.keys()[0] ?? "";
    expect(key).toContain("test:rl");
    expect(key).not.toContain("user-1");
    expect(key).not.toContain("session-a");
    expect(key).not.toContain("codex");
  });

  it("防重放原子占用，按会话隔离，窗口后可再次占用", async () => {
    const clock = fakeRedisClock(2_000_000);
    const redis = createFakeRedisEval(clock);
    const guard = createRedisReplayGuard({ client: redis, keyPrefix: "test:replay" });
    const input = { session, requestId: "req-1", windowMs: 1_000, now: clock.now() };

    await expect(guard.reserve(input)).resolves.toBe(true);
    await expect(guard.reserve(input)).resolves.toBe(false);
    await expect(guard.reserve({ ...input, session: { ...session, sessionId: "session-b" } })).resolves.toBe(true);
    clock.advance(1_001);
    await expect(guard.reserve({ ...input, now: clock.now() })).resolves.toBe(true);
  });

  it("脚本返回非法结果时抛错，由 Surface fail-closed", async () => {
    const limiter = createRedisRateLimiter({ client: { eval: async () => ["bad"] }, keyPrefix: "test:rl" });
    await expect(
      limiter.consume({ session, maxRequests: 1, windowMs: 60_000, now: Date.now() }),
    ).rejects.toThrow(/非法/);
  });

  it("两个 Surface 共享同一 Redis 限流预算", async () => {
    const clock = fakeRedisClock(3_000_000);
    const redis = createFakeRedisEval(clock);
    const a = surfaceWith(redis, 2);
    const b = surfaceWith(redis, 2);

    expect(await a.handle(request("a-1", "describe"))).toMatchObject({ ok: true });
    expect(await b.handle(request("b-1", "describe"))).toMatchObject({ ok: true });
    expect(await a.handle(request("a-2", "describe"))).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
  });

  it("两个 Surface 共享同一 Redis 重放窗口", async () => {
    const clock = fakeRedisClock(4_000_000);
    const redis = createFakeRedisEval(clock);
    const a = surfaceWith(redis);
    const b = surfaceWith(redis);

    const invoke = request("same-request", "invoke", {
      capability: "todo.add",
      input: { text: "买牛奶" },
    });
    const first = await a.handle(invoke);
    const second = await b.handle(invoke);
    expect(first).toMatchObject({ ok: true });
    expect(second).toMatchObject({ ok: false, error: { code: "REPLAY_DETECTED" } });
  });
});
