import { describe, expect, it, vi } from "vitest";
import { createDelegationEventHub } from "../lib/delegation-events.mjs";

const event = (userId, overrides = {}) => ({
  type: "credential_revoked",
  reason: "revoked",
  at: 123,
  credentialId: "dcr_1",
  delegationId: "del_1",
  sessionId: "ses_1",
  userId,
  agentId: "codex",
  ...overrides,
});

describe("052 · 进程内撤销事件总线替代实现", () => {
  it("按 userId 隔离订阅者，并支持退订", () => {
    const hub = createDelegationEventHub();
    const a = [];
    const b = [];
    const off = hub.subscribe("user-a", (item) => a.push(item));
    hub.subscribe("user-b", (item) => b.push(item));

    hub.publish(event("user-a"));
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(0);

    off();
    hub.publish(event("user-a"));
    expect(a).toHaveLength(1);
    expect(hub.size()).toBe(1);
  });

  it("单个订阅者抛错不影响其他订阅者", () => {
    const hub = createDelegationEventHub();
    const received = [];
    const bad = vi.fn(() => {
      throw new Error("socket gone");
    });
    hub.subscribe("u", bad);
    hub.subscribe("u", (item) => received.push(item));

    expect(() => hub.publish(event("u"))).not.toThrow();
    expect(bad).toHaveBeenCalledTimes(1);
    expect(received).toHaveLength(1);
  });
});
