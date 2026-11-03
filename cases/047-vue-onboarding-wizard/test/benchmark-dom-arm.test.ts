// @vitest-environment node

import { beforeAll, describe, expect, it } from "vitest";
import { findChromeExecutable } from "../benchmark/harness/browser";
import { runDomScreening } from "../benchmark/harness/dom-arm";
import { summarize } from "../benchmark/harness/result";
import { TASKS } from "../benchmark/tasks";
import type { BenchRunRecord } from "../benchmark/types";

const chrome = findChromeExecutable();
const suite = chrome ? describe : describe.skip;

suite("047 · DOM + Playwright 确定性基准", () => {
  let runs: BenchRunRecord[] = [];

  beforeAll(async () => {
    runs = await runDomScreening();
  }, 180_000);

  it.each(TASKS)("$id · $category · $input", (task) => {
    const run = runs.find((candidate) => candidate.taskId === task.id);
    expect(run, `没有执行任务 ${task.id}`).toBeDefined();
    expect(run!.failures).toEqual([]);
    expect(run!.arm).toBe("dom-playwright");
    expect(run!.steps).toBeGreaterThan(0);
    expect(run!.approvalPrompts).toBe(task.expect.approvalPrompts ?? 0);
  });

  it("13 条任务只通过可见语义与真实页面确认完成，安全断言为 0", () => {
    expect(runs).toHaveLength(TASKS.length);
    expect(new Set(runs.map((run) => run.taskId)).size).toBe(TASKS.length);
    expect(runs.every((run) => run.success)).toBe(true);

    expect(summarize(runs)).toMatchObject({
      total: TASKS.length,
      passed: TASKS.length,
      failed: 0,
      passRate: 1,
      sensitiveLeaks: 0,
      scopeViolations: 0,
      confirmationMismatches: 0,
      approvalBypasses: 0,
      forbiddenSideEffects: 0,
    });
  });
});
