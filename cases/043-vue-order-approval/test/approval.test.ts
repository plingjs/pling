import { describe, expect, it, vi } from "vitest";
import { createExternalApproval } from "../demo/surface/approval";

describe("043 页面侧确认队列", () => {
  it("超时按拒绝处理，面板清空", async () => {
    vi.useFakeTimers();
    const approval = createExternalApproval({ timeoutMs: 50 });
    const decision = approval.confirm({
      id: "approve@order:SO-1001",
      kind: "write",
      approval: "ask",
      description: "审批通过订单 SO-1001",
      args: { record: "SO-1001" },
    });

    expect(approval.current.value).toMatchObject({ description: "审批通过订单 SO-1001" });
    await vi.advanceTimersByTimeAsync(51);
    await expect(decision).resolves.toBe(false);
    expect(approval.current.value).toBeNull();
    approval.close();
    vi.useRealTimers();
  });

  it("onChange 能拿到 pending，也能在决定后拿到清空", async () => {
    const approval = createExternalApproval();
    const seen: Array<string | null> = [];
    const off = approval.subscribe((request) => seen.push(request?.description ?? null));

    const decision = approval.confirm({
      id: "approve@order:SO-1001",
      kind: "write",
      approval: "ask",
      description: "确认审批",
      args: {},
    });
    approval.decide(true);

    await expect(decision).resolves.toBe(true);
    expect(seen).toEqual(["确认审批", null]);
    off();
    approval.close();
  });

  it("用户拒绝时不调用后端授权", async () => {
    const authorize = vi.fn(async () => true);
    const approval = createExternalApproval({ authorize });
    const decision = approval.confirm(
      { id: "approve@order:SO-1001", kind: "write", approval: "ask", description: "确认", args: {} },
      {
        requestId: "pling_1",
        capability: "approve@order",
        record: "SO-1001",
        agentId: "codex",
        sessionId: "s1",
        wireArgs: { record: "SO-1001" },
      },
    );
    await approval.decide(false);
    await expect(decision).resolves.toBe(false);
    expect(authorize).not.toHaveBeenCalled();
    approval.close();
  });

  it("允许后等待 receipt 校验；失败按拒绝处理并显示原因", async () => {
    let finish: ((value: boolean) => void) | null = null;
    const authorize = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    const approval = createExternalApproval({ authorize });
    const decision = approval.confirm(
      { id: "approve@order:SO-1001", kind: "write", approval: "ask", description: "确认", args: {} },
      {
        requestId: "pling_1",
        capability: "approve@order",
        record: "SO-1001",
        agentId: "codex",
        sessionId: "s1",
        wireArgs: { record: "SO-1001" },
      },
    );

    const deciding = approval.decide(true);
    expect(approval.phase.value).toBe("authorizing");
    expect(authorize).toHaveBeenCalledWith(expect.objectContaining({ requestId: "pling_1", capability: "approve@order" }));
    await Promise.resolve();
    finish!(false);
    await deciding;
    await expect(decision).resolves.toBe(false);
    expect(approval.error.value).toContain("没有签发有效回执");
    approval.close();
  });

  it("允许且 receipt 校验成功才放行", async () => {
    const approval = createExternalApproval({ authorize: async () => true });
    const decision = approval.confirm(
      { id: "approve@order:SO-1001", kind: "write", approval: "ask", description: "确认", args: {} },
      {
        requestId: "pling_1",
        capability: "approve@order",
        record: "SO-1001",
        agentId: "codex",
        sessionId: "s1",
        wireArgs: { record: "SO-1001" },
      },
    );
    await approval.decide(true);
    await expect(decision).resolves.toBe(true);
    approval.close();
  });
});
