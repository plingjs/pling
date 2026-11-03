import { describe, expect, it } from "vitest";
import { createDelegationStore } from "../lib/delegation-store.mjs";

function codeOf(fn) {
  try {
    fn();
  } catch (error) {
    return error.code;
  }
  return "NO_ERROR";
}

describe("052 · 委托凭证文件存储适配器", () => {
  it("签发后只返回安全视图；introspect 不返回 token", () => {
    const store = createDelegationStore({ ttlMs: 60_000 });
    const issued = store.issue({
      userId: "user-1",
      agentId: "codex",
      scope: ["search_tickets", "close_ticket@ticket", "search_tickets"],
    });

    expect(issued.token.startsWith("plg_dlg_")).toBe(true);
    expect(issued.scope).toEqual(["search_tickets", "close_ticket@ticket"]);

    const view = store.introspect({ token: issued.token });
    expect(view).toMatchObject({
      userId: "user-1",
      agentId: "codex",
      sessionId: issued.sessionId,
      delegationId: issued.delegationId,
      scope: ["search_tickets", "close_ticket@ticket"],
    });
    expect(view).not.toHaveProperty("token");
    expect(JSON.stringify(view)).not.toContain(issued.token);
  });

  it("到期后立即拒绝", () => {
    let clock = 1_000;
    const store = createDelegationStore({ now: () => clock, ttlMs: 100 });
    const issued = store.issue({ userId: "u", agentId: "a", scope: ["read"] });
    clock = 1_100;
    expect(codeOf(() => store.introspect({ token: issued.token }))).toBe("DELEGATION_EXPIRED");
  });

  it("轮换会立即失效旧 token，但保持同一 session / delegation", () => {
    const store = createDelegationStore();
    const first = store.issue({ userId: "u", agentId: "a", scope: ["read"] });
    const second = store.refresh({ token: first.token, userId: "u" });

    expect(second.token).not.toBe(first.token);
    expect(second.credentialId).not.toBe(first.credentialId);
    expect(second.sessionId).toBe(first.sessionId);
    expect(second.delegationId).toBe(first.delegationId);
    expect(second.expiresAt).toBe(first.expiresAt);
    expect(store.introspect({ token: second.token }).sessionId).toBe(first.sessionId);
    expect(codeOf(() => store.introspect({ token: first.token }))).toBe("DELEGATION_REVOKED");
  });

  it("撤销后拒绝；跨用户不能轮换或撤销", () => {
    const store = createDelegationStore();
    const issued = store.issue({ userId: "owner", agentId: "a", scope: ["read"] });

    expect(codeOf(() => store.refresh({ token: issued.token, userId: "intruder" }))).toBe(
      "DELEGATION_BINDING_MISMATCH",
    );
    expect(codeOf(() => store.revoke({ token: issued.token, userId: "intruder" }))).toBe(
      "DELEGATION_BINDING_MISMATCH",
    );

    const revoked = store.revoke({ token: issued.token, userId: "owner" });
    expect(revoked.revokedAt).toBeTypeOf("number");
    expect(codeOf(() => store.introspect({ token: issued.token }))).toBe("DELEGATION_REVOKED");
  });

  it("scope 必须显式且有效，非法凭证统一拒绝", () => {
    const store = createDelegationStore();
    expect(codeOf(() => store.issue({ userId: "u", agentId: "a" }))).toBe("DELEGATION_INVALID_REQUEST");
    expect(codeOf(() => store.issue({ userId: "u", agentId: "a", scope: [] }))).toBe(
      "DELEGATION_INVALID_REQUEST",
    );
    expect(codeOf(() => store.introspect({ token: "not-a-credential" }))).toBe(
      "DELEGATION_INVALID_CREDENTIAL",
    );
  });
});
