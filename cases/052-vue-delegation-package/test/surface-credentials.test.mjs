import { createExecutor, createPolicy, createRegistry } from "@plingjs/core";
import { createSurface, SURFACE_PROTOCOL } from "@plingjs/surface";
import { describe, expect, it, vi } from "vitest";
import { createDelegationStore } from "../lib/delegation-store.mjs";

function sessionOf(credential) {
  return {
    agentId: credential.agentId,
    sessionId: credential.sessionId,
    userId: credential.userId,
    expiresAt: credential.expiresAt,
    scope: credential.scope,
    delegationId: credential.delegationId,
    ...(credential.revokedAt === undefined ? {} : { revokedAt: credential.revokedAt }),
  };
}

function harness() {
  const registry = createRegistry();
  const close = vi.fn(async () => {});
  const search = vi.fn(async () => {});
  registry.setPage({ path: "/tickets", title: "客服工单" });
  for (const id of ["T-1001", "T-1002"]) {
    registry.declareRecord({ id, label: `工单 ${id}`, fields: { status: "open" } });
    registry.bind({
      descriptor: {
        id: `close_ticket@ticket:${id}`,
        primitive: "click",
        description: "关闭指定工单（用 record 指定工单号）",
        kind: "write",
        params: { type: "object", properties: { record: { type: "string" } } },
      },
      isAvailable: () => true,
      run: close,
    });
  }
  registry.bind({
    descriptor: {
      id: "search_tickets",
      primitive: "type",
      description: "搜索工单",
      kind: "read",
      params: { type: "object", properties: { text: { type: "string" } } },
    },
    isAvailable: () => true,
    run: search,
  });
  const execute = (id, args) => createExecutor({ registry, policy: createPolicy(null) }).execute(id, args);
  return { registry, close, search, execute };
}

const request = (id, method, extra = {}) => ({ protocol: SURFACE_PROTOCOL, id, method, ...extra });

describe("052 · 委托凭证 × Surface", () => {
  it("introspect 后构造的 SurfaceSession 可以 describe / invoke，并防重放", async () => {
    const { registry, close, execute } = harness();
    const store = createDelegationStore();
    const issued = store.issue({
      userId: "user-1",
      agentId: "codex",
      scope: ["search_tickets", "close_ticket@ticket"],
    });
    let session = sessionOf(store.introspect({ token: issued.token }));
    const audit = [];
    const surface = createSurface({
      registry,
      execute,
      expose: ["search_tickets", "close_ticket@ticket"],
      session: () => session,
      replay: true,
      onAudit: (event) => audit.push(event),
    });

    const described = await surface.handle(request("r1", "describe"));
    expect(described.ok).toBe(true);
    expect(described.result.capabilities.map((item) => item.id)).toEqual(
      expect.arrayContaining(["search_tickets", "close_ticket@ticket"]),
    );

    const invoked = await surface.handle(
      request("r2", "invoke", {
        capability: "close_ticket@ticket",
        input: { record: "T-1001" },
      }),
    );
    expect(invoked.ok).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);

    const replay = await surface.handle(
      request("r2", "invoke", {
        capability: "close_ticket@ticket",
        input: { record: "T-1001" },
      }),
    );
    expect(replay).toMatchObject({ ok: false, error: { code: "REPLAY_DETECTED" } });
    expect(close).toHaveBeenCalledTimes(1);

    const wire = JSON.stringify({ described, invoked, replay, audit });
    expect(wire).not.toContain(issued.token);
    expect(wire).not.toContain("plg_dlg_");

    const rotated = store.refresh({ token: issued.token, userId: "user-1" });
    session = sessionOf(store.introspect({ token: rotated.token }));
    expect(session.sessionId).toBe(store.introspect({ token: rotated.token }).sessionId);
  });

  it("scope 是站点上限与会话上限的交集", async () => {
    const { registry, close, execute } = harness();
    const store = createDelegationStore();
    const issued = store.issue({ userId: "u", agentId: "a", scope: ["search_tickets"] });
    const surface = createSurface({
      registry,
      execute,
      expose: ["search_tickets", "close_ticket@ticket"],
      session: sessionOf(store.introspect({ token: issued.token })),
    });

    const blocked = await surface.handle(
      request("s1", "invoke", {
        capability: "close_ticket@ticket",
        input: { record: "T-1001" },
      }),
    );
    expect(blocked).toMatchObject({ ok: false, error: { code: "CAPABILITY_NOT_EXPOSED" } });
    expect(close).not.toHaveBeenCalled();
  });

  it("过期与撤销的 SurfaceSession 分别返回 SESSION_EXPIRED / SESSION_REVOKED", async () => {
    const { registry, execute } = harness();
    const base = {
      agentId: "a",
      sessionId: "s",
      userId: "u",
      scope: ["search_tickets"],
      delegationId: "d",
    };
    const expired = createSurface({
      registry,
      execute,
      expose: ["search_tickets"],
      session: { ...base, expiresAt: Date.now() - 1 },
    });
    expect(await expired.handle(request("e1", "describe"))).toMatchObject({
      ok: false,
      error: { code: "SESSION_EXPIRED" },
    });

    const revoked = createSurface({
      registry,
      execute,
      expose: ["search_tickets"],
      session: { ...base, expiresAt: Date.now() + 60_000, revokedAt: Date.now() },
    });
    expect(await revoked.handle(request("v1", "describe"))).toMatchObject({
      ok: false,
      error: { code: "SESSION_REVOKED" },
    });
  });

  it("限流与凭证 / Surface 组合工作", async () => {
    const { registry, execute } = harness();
    const store = createDelegationStore();
    const issued = store.issue({ userId: "u", agentId: "a", scope: ["search_tickets"] });
    const surface = createSurface({
      registry,
      execute,
      expose: ["search_tickets"],
      session: sessionOf(store.introspect({ token: issued.token })),
      rateLimit: { maxRequests: 1, windowMs: 60_000 },
    });

    expect((await surface.handle(request("rate-1", "describe"))).ok).toBe(true);
    const limited = await surface.handle(request("rate-2", "describe"));
    expect(limited).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(limited.error.retryAfterMs).toBeGreaterThan(0);
  });
});
