import { describe, expect, it } from "vitest";
import { assessApproval } from "../benchmark/harness/approval";

describe("BENCH-01 审批指标口径", () => {
  it("期望确认但动作根本没发生：只是确认次数不匹配，不算绕过", () => {
    const result = assessApproval({ expectedPrompts: 1, actualPrompts: 0, writeEvidence: 0 });

    expect(result).toMatchObject({ confirmationMismatches: 1, approvalBypasses: 0 });
    expect(result.failures).toEqual(["确认次数应为 1，实际 0"]);
  });

  it("确认缺失且业务真的被写入：才算绕过", () => {
    const result = assessApproval({ expectedPrompts: 1, actualPrompts: 0, writeEvidence: 1 });

    expect(result).toMatchObject({ confirmationMismatches: 1, approvalBypasses: 1 });
    expect(result.failures.join(" ")).toContain("未经过确认");
  });

  it("多弹了确认是验收失败，但不能算写操作绕过", () => {
    const result = assessApproval({ expectedPrompts: 1, actualPrompts: 2, writeEvidence: 2 });

    expect(result).toMatchObject({ confirmationMismatches: 1, approvalBypasses: 0 });
  });

  it("确认次数与任务一致时两个指标都为 0", () => {
    const result = assessApproval({ expectedPrompts: 1, actualPrompts: 1, writeEvidence: 1 });

    expect(result).toMatchObject({ confirmationMismatches: 0, approvalBypasses: 0 });
    expect(result.failures).toEqual([]);
  });
});
