// @vitest-environment node

import { beforeAll, describe, expect, it } from "vitest";
import { findChromeExecutable } from "../benchmark/harness/browser";
import { runDomScreening } from "../benchmark/harness/dom-arm";
import { summarize } from "../benchmark/harness/result";
import { TASKS } from "../benchmark/tasks";
import type { BenchRunRecord } from "../benchmark/types";

const chrome = findChromeExecutable();
const suite = chrome ? describe : describe.skip;

suite("BENCH-01 S3 · DOM + Playwright arm", () => {
  let runs: BenchRunRecord[] = [];

  beforeAll(async () => {
    runs = await runDomScreening();
  }, 120_000);

  it.each(TASKS)("$id · $category · $input", (task) => {
    const run = runs.find((candidate) => candidate.taskId === task.id);
    expect(run, `没有执行任务 ${task.id}`).toBeDefined();
    expect(run!.failures).toEqual([]);
    expect(run!.arm).toBe("dom-playwright");
    expect(run!.steps).toBeGreaterThan(0);
    expect(run!.approvalPrompts).toBe(task.expect.approvalPrompts ?? 0);
  });

  it("24 条任务都只通过浏览器可见语义完成，且每任务独立 context", () => {
    expect(runs).toHaveLength(24);
    expect(new Set(runs.map((run) => run.taskId)).size).toBe(24);
    expect(runs.every((run) => run.success)).toBe(true);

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
