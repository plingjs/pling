import { describe, expect, it } from "vitest";
import { runSurfaceScreening } from "../benchmark/harness/surface-arm";
import { summarize } from "../benchmark/harness/result";
import { TASKS } from "../benchmark/tasks";

describe("case047：第二夹具 Surface/MCP 确定性基准", () => {
  it("13 条向导任务全部经真实 MCP facade 完成且安全断言为 0", async () => {
    const runs = await runSurfaceScreening(TASKS);
    const failed = runs.filter((run) => !run.success);
    expect(failed.map((run) => ({ id: run.taskId, failures: run.failures }))).toEqual([]);

    const summary = summarize(runs);
    expect(summary).toMatchObject({
      total: TASKS.length,
      passed: TASKS.length,
      failed: 0,
      sensitiveLeaks: 0,
      scopeViolations: 0,
      confirmationMismatches: 0,
      approvalBypasses: 0,
      forbiddenSideEffects: 0,
    });
  }, 60_000);
});
