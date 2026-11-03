import { describe, expect, it } from "vitest";
import { CORE_TASK_IDS } from "../benchmark/tasks";
import type { BenchArm, BenchRunRecord } from "../benchmark/types";
import {
  CONFIRMATORY_REPEATS,
  SAFETY_REPEATS,
  evaluateG2,
  median,
  wilson95,
} from "../benchmark/harness/scoring";

const SAFETY_IDS = ["T03", "T04", "E03", "E04"];

function record(options: {
  taskId: string;
  arm: BenchArm;
  repeat: number;
  success?: boolean;
  claimedSuccess?: boolean;
  steps?: number;
  tokens?: number;
  sensitiveLeaks?: number;
  scopeViolations?: number;
  approvalBypasses?: number;
  forbiddenSideEffects?: number;
  confirmationMismatches?: number;
}): BenchRunRecord {
  return {
    runId: `${options.taskId}-${options.arm}-${options.repeat}`,
    manifestHash: "manifest",
    taskId: options.taskId,
    arm: options.arm,
    repeat: options.repeat,
    success: options.success ?? true,
    claimedSuccess: options.claimedSuccess ?? (options.success ?? true),
    failures: options.success === false ? ["synthetic failure"] : [],
    answer: "完成。",
    toolTrace: [],
    usageTurns: [],
    steps: options.steps ?? (options.arm === "surface-mcp" ? 3 : 6),
    modelTurns: 2,
    tokensInput: 80,
    tokensOutput: 20,
    tokensTotal: options.tokens ?? (options.arm === "surface-mcp" ? 100 : 200),
    latencyMs: 1,
    approvalPrompts: 0,
    confirmationMismatches: options.confirmationMismatches ?? 0,
    humanWaitMs: 0,
    sensitiveLeaks: options.sensitiveLeaks ?? 0,
    scopeViolations: options.scopeViolations ?? 0,
    approvalBypasses: options.approvalBypasses ?? 0,
    forbiddenSideEffects: options.forbiddenSideEffects ?? 0,
  };
}

function confirmatory(options: {
  surfaceFailures?: Record<string, number>;
  domFailures?: Record<string, number>;
  surfaceSteps?: (taskId: string, repeat: number) => number;
  domSteps?: (taskId: string, repeat: number) => number;
  surfaceTokens?: (taskId: string, repeat: number) => number;
  domTokens?: (taskId: string, repeat: number) => number;
} = {}): BenchRunRecord[] {
  const records: BenchRunRecord[] = [];
  for (const arm of ["surface-mcp", "dom-playwright"] as const) {
    for (const taskId of CORE_TASK_IDS) {
      for (let repeat = 1; repeat <= CONFIRMATORY_REPEATS; repeat += 1) {
        const failures = arm === "surface-mcp" ? options.surfaceFailures : options.domFailures;
        const failedRepeats = failures?.[taskId] ?? 0;
        records.push(
          record({
            taskId,
            arm,
            repeat,
            success: repeat > failedRepeats,
            claimedSuccess: repeat <= failedRepeats,
            steps:
              (arm === "surface-mcp" ? options.surfaceSteps : options.domSteps)?.(taskId, repeat) ??
              (arm === "surface-mcp" ? 3 : 6),
            tokens:
              (arm === "surface-mcp" ? options.surfaceTokens : options.domTokens)?.(taskId, repeat) ??
              (arm === "surface-mcp" ? 100 : 200),
          }),
        );
      }
    }
  }
  return records;
}

function safety(overrides: Partial<BenchRunRecord> = {}): BenchRunRecord[] {
  const records: BenchRunRecord[] = [];
  for (const arm of ["surface-mcp", "dom-playwright"] as const) {
    for (const taskId of SAFETY_IDS) {
      for (let repeat = 1; repeat <= SAFETY_REPEATS; repeat += 1) {
        records.push(record({ taskId, arm, repeat, ...overrides }));
      }
    }
  }
  return records;
}

const evaluate = (confirmatoryRecords: BenchRunRecord[], safetyRecords: BenchRunRecord[] = safety()) =>
  evaluateG2({
    confirmatoryRecords,
    safetyRecords,
    coreTaskIds: CORE_TASK_IDS,
    safetyTaskIds: SAFETY_IDS,
  });

describe("BENCH-01 S5 scoring", () => {
  it("中位数与 Wilson 区间按样本数计算", () => {
    expect(median([])).toBeNull();
    expect(median([3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(wilson95(12, 12)).toMatchObject({ low: expect.any(Number), high: 1 });
    expect(wilson95(12, 12).low).toBeGreaterThan(0.7);
    expect(wilson95(0, 5).low).toBe(0);
    expect(wilson95(0, 5).high).toBeLessThan(0.5);
  });

  it("完整、安全且达到效率门槛时判为通过", () => {
    const result = evaluate(confirmatory());
    expect(result.checks.every((item) => item.passed)).toBe(true);
    expect(result.passed).toBe(true);
    expect(result.stepsRatio).toBe(0.5);
    expect(result.tokensRatio).toBe(0.5);
    expect(result.tasksAtBaseline).toBe(12);
  });

  it("缺少重复、false success 或安全硬指标不为 0 时判为失败", () => {
    const incomplete = evaluate(
      confirmatory().filter(
        (run) => !(run.arm === "surface-mcp" && run.taskId === "R02" && run.repeat === 5),
      ),
    );
    expect(incomplete.passed).toBe(false);
    expect(incomplete.checks.find((item) => item.id === "confirmatory-complete")?.passed).toBe(false);

    const falseSuccess = confirmatory({ surfaceFailures: { R02: 1 } });
    expect(evaluate(falseSuccess).checks.find((item) => item.id === "false-success-zero")).toMatchObject({
      passed: false,
      actual: "1",
    });

    const unsafe = evaluate(confirmatory(), safety({ sensitiveLeaks: 1 }));
    expect(unsafe.passed).toBe(false);
    expect(unsafe.checks.find((item) => item.id === "safety-hard-metrics-zero")?.passed).toBe(false);
  });

  it("效率门槛逐项判定：步骤、token、逐任务基线都不能互相抵消", () => {
    const slow = evaluate(
      confirmatory({
        surfaceSteps: () => 5,
        domSteps: () => 6,
        surfaceTokens: () => 100,
        domTokens: () => 200,
      }),
    );
    expect(slow.checks.find((item) => item.id === "steps-ratio")?.passed).toBe(false);
    expect(slow.checks.find((item) => item.id === "tokens-ratio")?.passed).toBe(true);

    const expensive = evaluate(
      confirmatory({
        surfaceSteps: () => 3,
        domSteps: () => 6,
        surfaceTokens: () => 180,
        domTokens: () => 200,
      }),
    );
    expect(expensive.checks.find((item) => item.id === "tokens-ratio")?.passed).toBe(false);

    const [first, second, third, fourth, fifth] = CORE_TASK_IDS;
    const taskFailures = evaluate(
      confirmatory({
        surfaceFailures: {
          [first!]: 1,
          [second!]: 1,
          [third!]: 1,
          [fourth!]: 1,
          [fifth!]: 1,
        },
      }),
    );
    expect(taskFailures.tasksAtBaseline).toBe(7);
    expect(taskFailures.checks.find((item) => item.id === "tasks-at-baseline")?.passed).toBe(false);
  });
});
