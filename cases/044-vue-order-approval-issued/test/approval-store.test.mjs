import { describe, expect, it } from "vitest";
import { ApprovalError, createApprovalStore } from "../lib/approval-store.mjs";

const HASH = "a".repeat(64);

function draft(overrides = {}) {
  return {
    requestId: "pling_req_1",
    capability: "approve@order",
    record: "SO-1001",
    argsHash: HASH,
    agentId: "codex",
    sessionId: "mcp_session_1",
    expiresAt: 1_100_000,
    ...overrides,
  };
}

function expectCode(run, code) {
  try {
    run();
    throw new Error(`应该抛出 ${code}`);
  } catch (error) {
    expect(error).toBeInstanceOf(ApprovalError);
    expect(error.code).toBe(code);
  }
}

describe("044 后端签发 challenge 的审批回执存储", () => {
  it("challenge 由后端生成；审计视图不包含任何 token", () => {
    let now = 1_000_000;
    const store = createApprovalStore({ now: () => now });
    const granted = store.createChallenge({
      draft: { ...draft(), challengeId: "page_forged", userId: "page_forged_user" },
      userId: "user_demo_1",
    });

    expect(granted.challengeId).toMatch(/^apc_/);
    expect(granted.challengeId).not.toBe("page_forged");
    expect(granted.challengeToken).toMatch(/^apx_/);
    expect(store.inspectChallenge(granted.challengeId)).toMatchObject({
      challengeId: granted.challengeId,
      userId: "user_demo_1",
      binding: {
        challengeId: granted.challengeId,
        requestId: "pling_req_1",
        capability: "approve@order",
        record: "SO-1001",
        argsHash: HASH,
        userId: "user_demo_1",
        agentId: "codex",
        sessionId: "mcp_session_1",
      },
      grantedAt: null,
      receiptId: null,
    });
    expect(JSON.stringify(store.inspectChallenge(granted.challengeId))).not.toContain(granted.challengeToken);
  });

  it("合法回执只能消费一次，并且 audit 视图里没有 token", () => {
    let now = 1_000_000;
    const store = createApprovalStore({ now: () => now });
    const challenge = store.createChallenge({ draft: draft(), userId: "user_demo_1" });
    now += 1;
    const granted = store.grant({
      challengeId: challenge.challengeId,
      challengeToken: challenge.challengeToken,
      userId: "user_demo_1",
    });

    expect(granted.token).toMatch(/^apr_/);
    expect(store.inspect(granted.receiptId)).toMatchObject({
      receiptId: granted.receiptId,
      challengeId: challenge.challengeId,
      binding: { requestId: "pling_req_1", capability: "approve@order", userId: "user_demo_1" },
      consumedAt: null,
    });
    expect(JSON.stringify(store.inspect(granted.receiptId))).not.toContain(granted.token);

    now += 1;
    expect(store.consume({ token: granted.token, challengeId: challenge.challengeId, userId: "user_demo_1" })).toMatchObject({
      receiptId: granted.receiptId,
      challengeId: challenge.challengeId,
      consumedAt: now,
    });
    expectCode(
      () => store.consume({ token: granted.token, challengeId: challenge.challengeId, userId: "user_demo_1" }),
      "APPROVAL_ALREADY_USED",
    );
  });

  it("challenge 和 receipt 分别过期", () => {
    let now = 1_000_000;
    const store = createApprovalStore({ now: () => now, challengeTtlMs: 50, receiptTtlMs: 40 });
    expectCode(
      () => store.createChallenge({ draft: draft({ expiresAt: now }), userId: "user_demo_1" }),
      "APPROVAL_EXPIRED",
    );

    const challenge = store.createChallenge({ draft: draft({ expiresAt: now + 1_000 }), userId: "user_demo_1" });
    expect(challenge.expiresAt).toBe(now + 50);
    now += 51;
    expectCode(
      () =>
        store.grant({
          challengeId: challenge.challengeId,
          challengeToken: challenge.challengeToken,
          userId: "user_demo_1",
        }),
      "APPROVAL_EXPIRED",
    );

    now = 2_000_000;
    const fresh = store.createChallenge({
      draft: draft({ expiresAt: now + 1_000, requestId: "pling_req_2" }),
      userId: "user_demo_1",
    });
    const granted = store.grant({
      challengeId: fresh.challengeId,
      challengeToken: fresh.challengeToken,
      userId: "user_demo_1",
    });
    now += 41;
    expectCode(
      () => store.consume({ token: granted.token, challengeId: fresh.challengeId, userId: "user_demo_1" }),
      "APPROVAL_EXPIRED",
    );
  });

  it("grant 不再接受页面自带绑定；绑定只能来自后端 challenge", () => {
    const store = createApprovalStore({ now: () => 1_000_000 });
    const challenge = store.createChallenge({ draft: draft(), userId: "user_demo_1" });

    const granted = store.grant({
      challengeId: challenge.challengeId,
      challengeToken: challenge.challengeToken,
      userId: "user_demo_1",
      binding: { ...draft({ requestId: "page_override", argsHash: "b".repeat(64) }), userId: "user_demo_1" },
    });
    expect(store.inspect(granted.receiptId).binding).toMatchObject({
      requestId: "pling_req_1",
      argsHash: HASH,
      userId: "user_demo_1",
    });
  });

  it("错误 challengeToken、错误用户、错误 challengeId 都 fail-closed", () => {
    const store = createApprovalStore({ now: () => 1_000_000 });
    const challenge = store.createChallenge({ draft: draft(), userId: "user_demo_1" });

    expectCode(
      () => store.grant({ challengeId: challenge.challengeId, challengeToken: "apx_wrong", userId: "user_demo_1" }),
      "APPROVAL_NOT_FOUND",
    );
    expectCode(
      () => store.grant({ challengeId: challenge.challengeId, challengeToken: challenge.challengeToken, userId: "other" }),
      "APPROVAL_BINDING_MISMATCH",
    );

    const granted = store.grant({
      challengeId: challenge.challengeId,
      challengeToken: challenge.challengeToken,
      userId: "user_demo_1",
    });
    expectCode(
      () => store.consume({ token: granted.token, challengeId: "apc_other", userId: "user_demo_1" }),
      "APPROVAL_BINDING_MISMATCH",
    );
    expectCode(
      () => store.consume({ token: granted.token, challengeId: challenge.challengeId, userId: "other" }),
      "APPROVAL_BINDING_MISMATCH",
    );
  });

  it("同一 challenge 只能签发一次回执", () => {
    const store = createApprovalStore({ now: () => 1_000_000 });
    const challenge = store.createChallenge({ draft: draft(), userId: "user_demo_1" });
    store.grant({
      challengeId: challenge.challengeId,
      challengeToken: challenge.challengeToken,
      userId: "user_demo_1",
    });
    expectCode(
      () =>
        store.grant({
          challengeId: challenge.challengeId,
          challengeToken: challenge.challengeToken,
          userId: "user_demo_1",
        }),
      "APPROVAL_ALREADY_GRANTED",
    );
  });
});
