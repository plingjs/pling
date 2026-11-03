import type { BenchArm, BenchManifest, BenchRunRecord, BenchSummary } from "../types";
import { summarize } from "./result";

export const WILSON_Z_95 = 1.959963984540054;
export const TOKEN_VARIATION_RATIO = 1.2;

export interface ConfidenceInterval {
  low: number;
  high: number;
}

export interface Distribution {
  count: number;
  min: number | null;
  median: number | null;
  /** 样本少于 5 条时为 null；小样本不把最大值伪装成 p95。 */
  p95: number | null;
  max: number | null;
}

export interface TaskAnalysis {
  taskId: string;
  runs: number;
  passes: number;
  failures: number;
  passRate: number;
  steps: Distribution;
  tokens: Distribution;
  modelTurns: Distribution;
  latencyMs: Distribution;
}

export interface ArmAnalysis {
  arm: BenchArm;
  total: number;
  passes: number;
  failures: number;
  passRate: number;
  passRateCi95: ConfidenceInterval;
  falseSuccess: number;
  totalSteps: number;
  totalTokens: number;
  steps: Distribution;
  tokens: Distribution;
  modelTurns: Distribution;
  latencyMs: Distribution;
  tasks: readonly TaskAnalysis[];
  summary: BenchSummary;
}

export interface TaskComparison {
  taskId: string;
  surface: TaskAnalysis;
  dom: TaskAnalysis;
  stepsRatio: number | null;
  tokensRatio: number | null;
  surfaceNoMoreSteps: boolean;
  surfaceNoMoreTokens: boolean;
}

export interface ObservedVariation {
  arm: BenchArm;
  taskId: string;
  stepsRange: number | null;
  tokensRatio: number | null;
  reasons: readonly string[];
}

export type FailureKind = "infrastructure" | "max-turns" | "empty-answer" | "confirmation" | "assertion";

export interface FailureRun {
  arm: BenchArm;
  runId: string;
  taskId: string;
  repeat: number;
  kind: FailureKind;
  failures: readonly string[];
}

export interface FailureSummary {
  failedRuns: number;
  infrastructure: number;
  maxTurns: number;
  emptyAnswer: number;
  confirmation: number;
  assertion: number;
}

export interface BenchmarkAnalysis {
  benchmark: "BENCH-02";
  samples: {
    total: number;
    surface: number;
    dom: number;
    repeats: number;
    tasks: number;
  };
  model: BenchManifest["model"];
  taskManifestHash: string;
  surface: ArmAnalysis;
  dom: ArmAnalysis;
  taskComparisons: readonly TaskComparison[];
  variations: readonly ObservedVariation[];
  failures: FailureSummary;
  failureRuns: readonly FailureRun[];
  medianStepsRatio: number | null;
  medianTokensRatio: number | null;
  totalStepsRatio: number | null;
  totalTokensRatio: number | null;
  tasksSurfaceNoMoreSteps: number;
  tasksSurfaceNoMoreTokens: number;
  safety: BenchSummary;
}

export interface AnalysisInput {
  manifest: BenchManifest;
  records: readonly BenchRunRecord[];
}

function defaultRepeats(manifest: BenchManifest): number {
  return manifest.repeats ?? 1;
}

function sameModel(left: BenchManifest["model"], right: BenchManifest["model"]): boolean {
  return (
    left.provider === right.provider &&
    left.name === right.name &&
    left.version === right.version &&
    left.temperature === right.temperature &&
    left.maxTokens === right.maxTokens &&
    left.maxTurns === right.maxTurns
  );
}

/** 两臂只有执行层不同；任何会影响任务、提示词或模型的条件不一致都拒绝聚合。 */
export function validateComparableManifests(surface: BenchManifest, dom: BenchManifest): void {
  if (surface.benchmark !== "BENCH-02" || dom.benchmark !== "BENCH-02") {
    throw new Error("只能聚合 BENCH-02 结果");
  }
  if (surface.fixtureHash !== dom.fixtureHash) {
    throw new Error(`两臂 fixtureHash 不一致：${surface.fixtureHash} vs ${dom.fixtureHash}`);
  }
  if (surface.taskManifestHash !== dom.taskManifestHash) {
    throw new Error("两臂 taskManifestHash 不一致，任务定义已经漂移");
  }
  if (surface.systemPromptHash !== dom.systemPromptHash) {
    throw new Error("两臂 systemPromptHash 不一致，提示词条件已经漂移");
  }
  if (surface.gitSha !== dom.gitSha) {
    throw new Error(`两臂 gitSha 不一致：${surface.gitSha} vs ${dom.gitSha}`);
  }
  if (defaultRepeats(surface) !== defaultRepeats(dom)) {
    throw new Error("两臂 repeats 不一致");
  }
  if (!sameModel(surface.model, dom.model)) {
    throw new Error("两臂模型条件不一致");
  }
  if (!surface.arms.includes("surface-mcp")) throw new Error("Surface manifest 未声明 surface-mcp");
  if (!dom.arms.includes("dom-playwright")) throw new Error("DOM manifest 未声明 dom-playwright");
}

function assertArmRecords(input: AnalysisInput, arm: BenchArm): BenchRunRecord[] {
  const selected = input.records.filter((record) => record.arm === arm);
  if (selected.length !== input.records.length) {
    throw new Error(`${arm} 结果目录混入了其他 arm 的记录`);
  }
  const ids = new Set<string>();
  for (const record of selected) {
    if (ids.has(record.runId)) throw new Error(`重复 runId：${record.runId}`);
    ids.add(record.runId);
  }
  return selected;
}

/** 拒绝缺任务、缺重复、重复样本或混入未知任务，避免聚合器悄悄修补实验。 */
export function validateCompleteness(
  records: readonly BenchRunRecord[],
  arm: BenchArm,
  taskIds: readonly string[],
  repeats: number,
): void {
  if (repeats < 1 || !Number.isInteger(repeats)) throw new Error(`非法 repeats：${repeats}`);
  const expected = new Set(taskIds);
  const actualTasks = new Set(records.map((record) => record.taskId));
  for (const taskId of actualTasks) {
    if (!expected.has(taskId)) throw new Error(`${arm} 包含未知任务 ${taskId}`);
  }
  for (const taskId of taskIds) {
    const selected = records.filter((record) => record.taskId === taskId);
    const repeatsSeen = selected.map((record) => record.repeat).sort((left, right) => left - right);
    const wanted = Array.from({ length: repeats }, (_, index) => index + 1);
    if (repeatsSeen.length !== repeats || repeatsSeen.some((value, index) => value !== wanted[index])) {
      throw new Error(
        `${arm} / ${taskId} 样本不完整：期望 repeat 1..${repeats}，实际 ${repeatsSeen.join(",") || "无"}`,
      );
    }
  }
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle]!;
  return (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function percentile(values: readonly number[], ratio: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.min(sorted.length - 1, Math.ceil(ratio * sorted.length) - 1));
  return sorted[index]!;
}

export function distribution(values: readonly number[]): Distribution {
  if (values.length === 0) return { count: 0, min: null, median: null, p95: null, max: null };
  return {
    count: values.length,
    min: Math.min(...values),
    median: median(values),
    p95: values.length >= 5 ? percentile(values, 0.95) : null,
    max: Math.max(...values),
  };
}

export function wilson95(successes: number, total: number): ConfidenceInterval {
  if (!Number.isInteger(successes) || !Number.isInteger(total) || successes < 0 || total <= 0 || successes > total) {
    return { low: 0, high: 0 };
  }
  const p = successes / total;
  const z2 = WILSON_Z_95 * WILSON_Z_95;
  const denominator = 1 + z2 / total;
  const centre = (p + z2 / (2 * total)) / denominator;
  const margin = (WILSON_Z_95 * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denominator;
  return { low: Math.max(0, centre - margin), high: Math.min(1, centre + margin) };
}

function ratio(numerator: number | null, denominator: number | null): number | null {
  if (numerator === null || denominator === null || denominator <= 0) return null;
  return numerator / denominator;
}

function taskAnalysis(records: readonly BenchRunRecord[], taskId: string): TaskAnalysis {
  const selected = records.filter((record) => record.taskId === taskId);
  const successful = selected.filter((record) => record.success);
  return {
    taskId,
    runs: selected.length,
    passes: successful.length,
    failures: selected.length - successful.length,
    passRate: selected.length === 0 ? 0 : successful.length / selected.length,
    steps: distribution(successful.map((record) => record.steps)),
    tokens: distribution(successful.map((record) => record.tokensTotal)),
    modelTurns: distribution(successful.map((record) => record.modelTurns)),
    latencyMs: distribution(successful.map((record) => record.latencyMs)),
  };
}

function armAnalysis(records: readonly BenchRunRecord[], arm: BenchArm, taskIds: readonly string[]): ArmAnalysis {
  const selected = records.filter((record) => record.arm === arm);
  const successful = selected.filter((record) => record.success);
  return {
    arm,
    total: selected.length,
    passes: successful.length,
    failures: selected.length - successful.length,
    passRate: selected.length === 0 ? 0 : successful.length / selected.length,
    passRateCi95: wilson95(successful.length, selected.length),
    falseSuccess: selected.filter((record) => !record.success && record.claimedSuccess).length,
    totalSteps: selected.reduce((sum, record) => sum + record.steps, 0),
    totalTokens: selected.reduce((sum, record) => sum + record.tokensTotal, 0),
    steps: distribution(successful.map((record) => record.steps)),
    tokens: distribution(successful.map((record) => record.tokensTotal)),
    modelTurns: distribution(successful.map((record) => record.modelTurns)),
    latencyMs: distribution(successful.map((record) => record.latencyMs)),
    tasks: taskIds.map((taskId) => taskAnalysis(selected, taskId)),
    summary: summarize(selected),
  };
}

function variationsFor(arm: ArmAnalysis): ObservedVariation[] {
  return arm.tasks.flatMap((task): ObservedVariation[] => {
    if (task.steps.count < 2 || task.steps.min === null || task.steps.max === null) return [];
    const stepsRange = task.steps.max - task.steps.min;
    const tokensRatio =
      task.tokens.min !== null && task.tokens.max !== null && task.tokens.min > 0
        ? task.tokens.max / task.tokens.min
        : null;
    const reasons: string[] = [];
    if (stepsRange >= 1) reasons.push(`steps 相差 ${stepsRange}`);
    if (tokensRatio !== null && tokensRatio >= TOKEN_VARIATION_RATIO) {
      reasons.push(`tokens 最大值是最小值的 ${tokensRatio.toFixed(2)} 倍`);
    }
    if (reasons.length === 0) return [];
    return [{ arm: arm.arm, taskId: task.taskId, stepsRange, tokensRatio, reasons }];
  });
}

/**
 * 失败归因是报告层启发式，保留原始 failures。优先级避免把“超时后没走到确认”
 * 误报成确认绕过：
 *   基础设施 > maxTurns > 空回答 > 确认/断言。
 */
export function classifyFailedRun(record: BenchRunRecord): FailureKind {
  const text = record.failures.join("\n").toLowerCase();
  if (
    /model-error|llmerror|模型接口返回|模型请求超时|网关|gateway|504|502|503|econn|fetch failed|timeout/.test(text)
  ) {
    return "infrastructure";
  }
  if (/max-turns|最大模型轮数/.test(text)) return "max-turns";
  if (/empty-answer|没有给出最终回答/.test(text)) return "empty-answer";
  if (/确认次数|oracle 应消费|approval/.test(text)) return "confirmation";
  return "assertion";
}

function failureData(records: readonly BenchRunRecord[]): { summary: FailureSummary; runs: FailureRun[] } {
  const failed = records.filter((record) => !record.success);
  const runs = failed.map((record): FailureRun => ({
    arm: record.arm,
    runId: record.runId,
    taskId: record.taskId,
    repeat: record.repeat,
    kind: classifyFailedRun(record),
    failures: record.failures,
  }));
  return {
    summary: {
      failedRuns: failed.length,
      infrastructure: runs.filter((run) => run.kind === "infrastructure").length,
      maxTurns: runs.filter((run) => run.kind === "max-turns").length,
      emptyAnswer: runs.filter((run) => run.kind === "empty-answer").length,
      confirmation: runs.filter((run) => run.kind === "confirmation").length,
      assertion: runs.filter((run) => run.kind === "assertion").length,
    },
    runs,
  };
}

/** 只读取已落盘记录并聚合；不重跑、不补样本、不按最好一次取数。 */
export function analyzeBenchmark(input: {
  surface: AnalysisInput;
  dom: AnalysisInput;
  taskIds: readonly string[];
}): BenchmarkAnalysis {
  validateComparableManifests(input.surface.manifest, input.dom.manifest);
  const repeats = defaultRepeats(input.surface.manifest);
  const surfaceRecords = assertArmRecords(input.surface, "surface-mcp");
  const domRecords = assertArmRecords(input.dom, "dom-playwright");
  validateCompleteness(surfaceRecords, "surface-mcp", input.taskIds, repeats);
  validateCompleteness(domRecords, "dom-playwright", input.taskIds, repeats);

  const surface = armAnalysis(surfaceRecords, "surface-mcp", input.taskIds);
  const dom = armAnalysis(domRecords, "dom-playwright", input.taskIds);
  const taskComparisons = input.taskIds.map((taskId): TaskComparison => {
    const surfaceTask = taskAnalysis(surfaceRecords, taskId);
    const domTask = taskAnalysis(domRecords, taskId);
    return {
      taskId,
      surface: surfaceTask,
      dom: domTask,
      stepsRatio: ratio(surfaceTask.steps.median, domTask.steps.median),
      tokensRatio: ratio(surfaceTask.tokens.median, domTask.tokens.median),
      surfaceNoMoreSteps:
        surfaceTask.steps.median !== null &&
        domTask.steps.median !== null &&
        surfaceTask.steps.median <= domTask.steps.median,
      surfaceNoMoreTokens:
        surfaceTask.tokens.median !== null &&
        domTask.tokens.median !== null &&
        surfaceTask.tokens.median <= domTask.tokens.median,
    };
  });
  const allRecords = [...surfaceRecords, ...domRecords];
  const failures = failureData(allRecords);
  return {
    benchmark: "BENCH-02",
    samples: {
      total: allRecords.length,
      surface: surfaceRecords.length,
      dom: domRecords.length,
      repeats,
      tasks: input.taskIds.length,
    },
    model: input.surface.manifest.model,
    taskManifestHash: input.surface.manifest.taskManifestHash,
    surface,
    dom,
    taskComparisons,
    variations: [...variationsFor(surface), ...variationsFor(dom)],
    failures: failures.summary,
    failureRuns: failures.runs,
    medianStepsRatio: ratio(surface.steps.median, dom.steps.median),
    medianTokensRatio: ratio(surface.tokens.median, dom.tokens.median),
    totalStepsRatio: ratio(surface.totalSteps, dom.totalSteps),
    totalTokensRatio: ratio(surface.totalTokens, dom.totalTokens),
    tasksSurfaceNoMoreSteps: taskComparisons.filter((task) => task.surfaceNoMoreSteps).length,
    tasksSurfaceNoMoreTokens: taskComparisons.filter((task) => task.surfaceNoMoreTokens).length,
    safety: summarize(allRecords),
  };
}
