import { describe, expect, it, vi } from "vitest";
import { createExternalApproval } from "../demo/surface/approval";

describe("042 页面侧确认队列", () => {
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
});
