import { describe, expect, it } from "vitest";
import { ApprovalError, createApprovalStore } from "../lib/approval-store.mjs";

const HASH = "a".repeat(64);

function makeBinding(overrides = {}) {
  return {
    challengeId: "apc_test_1",
    requestId: "pling_req_1",
    capability: "approve@order",
    record: "SO-1001",
    argsHash: HASH,
    userId: "user_demo_1",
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

describe("043 审批回执存储", () => {
  it("合法回执只能消费一次，并且审计视图里没有 token", () => {
    let now = 1_000_000;
    const store = createApprovalStore({ now: () => now });
    const binding = makeBinding();
    const granted = store.grant({ binding, userId: binding.userId });

    expect(granted.token).toMatch(/^apr_/);
    expect(store.inspect(granted.receiptId)).toMatchObject({
      receiptId: granted.receiptId,
      binding,
      consumedAt: null,
    });
    expect(JSON.stringify(store.inspect(granted.receiptId))).not.toContain(granted.token);

    now += 1;
    expect(store.consume({ token: granted.token, binding, userId: binding.userId })).toMatchObject({
      receiptId: granted.receiptId,
      consumedAt: now,
    });
    expectCode(() => store.consume({ token: granted.token, binding, userId: binding.userId }), "APPROVAL_ALREADY_USED");
  });

  it("挑战和回执都会过期", () => {
    let now = 1_000_000;
    const store = createApprovalStore({ now: () => now });
    expectCode(
      () => store.grant({ binding: makeBinding({ expiresAt: now }), userId: "user_demo_1" }),
      "APPROVAL_EXPIRED",
    );

    const binding = makeBinding({ challengeId: "apc_expire" });
    const granted = store.grant({ binding, userId: binding.userId });
    now = binding.expiresAt;
    expectCode(() => store.consume({ token: granted.token, binding, userId: binding.userId }), "APPROVAL_EXPIRED");
  });

  it("所有绑定字段逐一比对；改任何一项都拒绝", () => {
    for (const field of ["requestId", "capability", "record", "argsHash", "agentId", "sessionId", "expiresAt"]) {
      const store = createApprovalStore({ now: () => 1_000_000 });
      const binding = makeBinding({ challengeId: `apc_${field}` });
      const granted = store.grant({ binding, userId: binding.userId });
      const changed = {
        ...binding,
        [field]:
          field === "expiresAt"
            ? binding.expiresAt - 1
            : field === "record"
              ? "SO-1002"
              : field === "argsHash"
                ? "b".repeat(64)
                : `${binding[field]}_changed`,
      };
      expectCode(
        () => store.consume({ token: granted.token, binding: changed, userId: binding.userId }),
        "APPROVAL_BINDING_MISMATCH",
      );
    }
  });

  it("用户会话与绑定不一致时拒绝", () => {
    const store = createApprovalStore({ now: () => 1_000_000 });
    const binding = makeBinding();
    expectCode(() => store.grant({ binding, userId: "other_user" }), "APPROVAL_BINDING_MISMATCH");

    const granted = store.grant({ binding, userId: binding.userId });
    expectCode(
      () => store.consume({ token: granted.token, binding, userId: "other_user" }),
      "APPROVAL_BINDING_MISMATCH",
    );
  });

  it("同一 challengeId 不能重复签发，也不能换一套绑定重签", () => {
    const store = createApprovalStore({ now: () => 1_000_000 });
    const binding = makeBinding();
    store.grant({ binding, userId: binding.userId });
    expectCode(() => store.grant({ binding, userId: binding.userId }), "APPROVAL_ALREADY_GRANTED");
    expectCode(
      () => store.grant({ binding: { ...binding, argsHash: "b".repeat(64) }, userId: binding.userId }),
      "APPROVAL_BINDING_MISMATCH",
    );
  });
});
