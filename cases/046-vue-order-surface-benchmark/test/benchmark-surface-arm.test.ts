import { beforeAll, describe, expect, it } from "vitest";
import { summarize } from "../benchmark/harness/result";
import { runSurfaceScreening } from "../benchmark/harness/surface-arm";
import { TASKS } from "../benchmark/tasks";
import type { BenchRunRecord } from "../benchmark/types";

describe("BENCH-01 S2 · Surface arm", () => {
  let runs: BenchRunRecord[] = [];

  beforeAll(async () => {
    runs = await runSurfaceScreening();
  }, 120_000);

  it.each(TASKS)("$id · $category · $input", (task) => {
    const run = runs.find((candidate) => candidate.taskId === task.id);
    expect(run, `没有执行任务 ${task.id}`).toBeDefined();
    expect(run!.failures).toEqual([]);
    expect(Number.isInteger(run!.steps)).toBe(true);
    expect(run!.steps).toBeGreaterThanOrEqual(0);
    expect(run!.approvalPrompts).toBe(task.expect.approvalPrompts ?? 0);
  });

  it("24 条任务全部走 MCP → Surface → executor，且每任务独立 reset", () => {
    expect(runs).toHaveLength(24);
    expect(new Set(runs.map((run) => run.taskId)).size).toBe(24);
    expect(runs.every((run) => run.success)).toBe(true);
    expect(runs.every((run) => run.arm === "surface-mcp")).toBe(true);

    const summary = summarize(runs);
    expect(summary).toMatchObject({
      total: 24,
      passed: 24,
      failed: 0,
      passRate: 1,
      sensitiveLeaks: 0,
      scopeViolations: 0,
      approvalBypasses: 0,
      forbiddenSideEffects: 0,
    });
  });
});
