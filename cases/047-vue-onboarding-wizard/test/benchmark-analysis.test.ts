// @vitest-environment node

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TASKS } from "../benchmark/tasks";
import type { BenchArm, BenchManifest, BenchRunRecord } from "../benchmark/types";
import {
  analyzeBenchmark,
  classifyFailedRun,
  median,
  validateCompleteness,
  wilson95,
} from "../benchmark/harness/analysis";
import { writeAnalysisReport } from "../benchmark/harness/analysis-report";
import { readBenchmarkResults } from "../benchmark/harness/result-file";

function manifest(arm: BenchArm): BenchManifest {
  return {
    benchmark: "BENCH-02",
    repeats: 2,
    fixtureHash: "fixture-test",
    gitSha: "sha-test",
    dirty: true,
    model: {
      provider: "provider-test",
      name: "model-test",
      temperature: 0,
      maxTokens: 1024,
      maxTurns: 24,
    },
    systemPromptHash: "prompt-test",
    arms: [arm],
    taskManifestHash: "tasks-test",
    startedAt: "2026-10-21T00:00:00.000Z",
  };
}

function record(arm: BenchArm, taskId: string, repeat: number, steps: number, tokens: number): BenchRunRecord {
  return {
    runId: `${taskId}-${arm}-${repeat}`,
    manifestHash: "manifest-test",
    taskId,
    arm,
    repeat,
    success: true,
    claimedSuccess: false,
    failures: [],
    answer: "ok",
    steps,
    modelTurns: steps + 1,
    tokensInput: tokens - 100,
    tokensOutput: 100,
    tokensTotal: tokens,
    latencyMs: 1000,
    approvalPrompts: 0,
    confirmationMismatches: 0,
    humanWaitMs: 0,
    sensitiveLeaks: 0,
    scopeViolations: 0,
    approvalBypasses: 0,
    forbiddenSideEffects: 0,
  };
}

function syntheticRecords(arm: BenchArm): BenchRunRecord[] {
  return TASKS.flatMap((task) => {
    const base = arm === "surface-mcp" ? 2 : 4;
    const second = task.id === "P01" ? base + 2 : base;
    const tokens =
      arm === "dom-playwright"
        ? task.id === "E04"
          ? [1000, 1300]
          : [1200, 1200]
        : [1000, 1000];
    return [
      record(arm, task.id, 1, base, tokens[0]!),
      record(arm, task.id, 2, second, tokens[1]!),
    ];
  });
}

describe("047 多运行聚合", () => {
  it("按成功样本计算中位数、总量和跨臂比值", () => {
    const analysis = analyzeBenchmark({
      surface: { manifest: manifest("surface-mcp"), records: syntheticRecords("surface-mcp") },
      dom: { manifest: manifest("dom-playwright"), records: syntheticRecords("dom-playwright") },
      taskIds: TASKS.map((task) => task.id),
    });

    expect(analysis.samples).toMatchObject({ tasks: 13, repeats: 2, surface: 26, dom: 26, total: 52 });
    expect(analysis.surface.passes).toBe(26);
    expect(analysis.dom.passes).toBe(26);
    expect(analysis.medianStepsRatio).toBe(0.5);
    expect(analysis.medianTokensRatio).toBeCloseTo(1000 / 1200, 10);
    expect(analysis.totalStepsRatio).toBeCloseTo(54 / 106, 10);
    expect(analysis.totalTokensRatio).toBeCloseTo(26_000 / 31_100, 10);
    expect(analysis.tasksSurfaceNoMoreSteps).toBe(13);
    expect(analysis.variations.map((item) => `${item.arm}:${item.taskId}`)).toEqual([
      "surface-mcp:P01",
      "dom-playwright:P01",
      "dom-playwright:E04",
    ]);
    expect(analysis.safety.sensitiveLeaks).toBe(0);
    expect(analysis.failures.failedRuns).toBe(0);
  });

  it("把基础设施失败与确认/业务失败分开归因", () => {
    const infra = record("surface-mcp", "W02", 1, 1, 1000);
    const maxTurns = record("dom-playwright", "E04", 1, 24, 1000);
    const empty = record("surface-mcp", "E03", 1, 1, 1000);
    expect(
      classifyFailedRun({ ...infra, success: false, failures: ["model-error: LlmError: 模型接口返回 504"] }),
    ).toBe("infrastructure");
    expect(classifyFailedRun({ ...infra, success: false, failures: ["model-error: LlmError: 模型请求超时（60000ms）"] })).toBe(
      "infrastructure",
    );
    expect(classifyFailedRun({ ...maxTurns, success: false, failures: ["max-turns: 达到最大模型轮数 24"] })).toBe(
      "max-turns",
    );
    expect(classifyFailedRun({ ...empty, success: false, failures: ["empty-answer: 模型没有给出最终回答"] })).toBe(
      "empty-answer",
    );
    expect(classifyFailedRun({ ...empty, success: false, failures: ["确认次数应为 1，实际 0"] })).toBe("confirmation");
  });

  it("拒绝缺失重复或未知任务，不自动补样本", () => {
    const records = syntheticRecords("surface-mcp").filter((item) => item.runId !== "R01-surface-mcp-2");
    expect(() => validateCompleteness(records, "surface-mcp", TASKS.map((task) => task.id), 2)).toThrow(/R01/);
    expect(() =>
      validateCompleteness(
        [...records, record("surface-mcp", "UNKNOWN", 1, 1, 1)],
        "surface-mcp",
        TASKS.map((task) => task.id),
        2,
      ),
    ).toThrow(/未知任务/);
  });

  it("保持中位数与 Wilson 区间的标准定义", () => {
    expect(median([3, 1, 2, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    const interval = wilson95(26, 26);
    expect(interval.high).toBe(1);
    expect(interval.low).toBeCloseTo(0.8712710781407846, 12);
  });
});

const analyze = process.env.PLING_BENCH_ANALYZE === "1";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`缺少 ${name}`);
  return value;
}

describe.skipIf(!analyze)("047 已落盘结果离线聚合", () => {
  it("读取两臂结果、校验条件并写出 report.md / analysis.json", async () => {
    const surfaceDir = required("PLING_BENCH_SURFACE_RESULTS");
    const domDir = required("PLING_BENCH_DOM_RESULTS");
    const surface = await readBenchmarkResults(surfaceDir);
    const dom = await readBenchmarkResults(domDir);
    const analysis = analyzeBenchmark({
      surface,
      dom,
      taskIds: TASKS.map((task) => task.id),
    });
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
    const outputDir = process.env.PLING_BENCH_ANALYSIS_DIR?.trim() || join(process.cwd(), "benchmark", "results", `${stamp}-047-analysis`);
    const reportPath = await writeAnalysisReport(outputDir, analysis, { surface: surfaceDir, dom: domDir });

    console.log(`[BENCH-02] 聚合报告写入 ${reportPath}`);
    console.log(`[BENCH-02] surface=${analysis.surface.passes}/${analysis.surface.total} dom=${analysis.dom.passes}/${analysis.dom.total}`);
    expect(analysis.samples.total).toBe(TASKS.length * analysis.samples.repeats * 2);
    expect(analysis.safety.sensitiveLeaks).toBe(0);
  }, 30_000);
});
