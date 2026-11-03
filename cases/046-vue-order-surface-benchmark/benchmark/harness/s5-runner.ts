import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CORE_TASK_IDS, TASKS } from "../tasks";
import type {
  BenchArm,
  BenchManifest,
  BenchPhase,
  BenchRunJob,
  BenchRunRecord,
  BenchSummary,
  BenchTask,
} from "../types";
import {
  SAFETY_REPLAY_TASK_IDS,
  confirmatoryPlan,
  safetyReplayPlan,
  screeningPlan,
} from "./plan";
import { serializeRun, writeBenchmarkResults } from "./result-file";

export const S5_PHASES = ["confirmatory", "safety"] as const;

export function parsePhase(value: string | undefined): BenchPhase {
  const phase = (value ?? "confirmatory").trim();
  if (phase === "screening" || phase === "confirmatory" || phase === "safety") return phase;
  throw new Error(`未知 S5 阶段：${value}；可选 screening / confirmatory / safety`);
}

export function phaseJobs(phase: BenchPhase): BenchRunJob[] {
  if (phase === "confirmatory") return confirmatoryPlan();
  if (phase === "safety") return safetyReplayPlan();
  return screeningPlan();
}

export function phaseTasks(phase: BenchPhase): BenchTask[] {
  const ids =
    phase === "confirmatory"
      ? new Set<string>(CORE_TASK_IDS)
      : phase === "safety"
        ? new Set<string>(SAFETY_REPLAY_TASK_IDS)
        : null;
  return TASKS.filter((task) => (ids ? ids.has(task.id) : true));
}

export function jobsForArm(jobs: readonly BenchRunJob[], arm: BenchArm): BenchRunJob[] {
  return jobs.filter((job) => job.arm === arm);
}

export function s5OutputDir(options: {
  root: string;
  stamp: string;
  gitSha: string;
  phase: BenchPhase;
  arm: BenchArm;
}): string {
  const armLabel = options.arm === "surface-mcp" ? "surface" : "dom";
  return join(
    options.root,
    "benchmark",
    "results",
    `${options.stamp}-${options.gitSha.slice(0, 7)}-${options.phase}-${armLabel}`,
  );
}

function infrastructureFailure(options: {
  task: BenchTask;
  arm: BenchArm;
  repeat: number;
  manifestHash: string;
  error: unknown;
}): BenchRunRecord {
  const message = options.error instanceof Error
    ? `${options.error.name}: ${options.error.message}`
    : String(options.error);
  return {
    runId: `${options.task.id}-${options.arm}-${options.repeat}`,
    manifestHash: options.manifestHash,
    taskId: options.task.id,
    arm: options.arm,
    repeat: options.repeat,
    success: false,
    claimedSuccess: false,
    failures: [`基础设施：${message}`],
    answer: "",
    toolTrace: [],
    usageTurns: [],
    steps: 0,
    modelTurns: 0,
    tokensInput: 0,
    tokensOutput: 0,
    tokensTotal: 0,
    latencyMs: 0,
    approvalPrompts: 0,
    confirmationMismatches: 0,
    humanWaitMs: 0,
    sensitiveLeaks: 0,
    scopeViolations: 0,
    approvalBypasses: 0,
    forbiddenSideEffects: 0,
  };
}

export interface S5PhaseRunOptions {
  phase: BenchPhase;
  arm: BenchArm;
  tasks: readonly BenchTask[];
  jobs: readonly BenchRunJob[];
  manifest: BenchManifest;
  manifestHash: string;
  outputDir: string;
  execute: (task: BenchTask, repeat: number) => Promise<BenchRunRecord>;
  /** 预注册要求每 arm 先跑一次不计入结果的 warm-up；测试可显式关闭。 */
  warmup?: boolean;
  onRecord?: (record: BenchRunRecord, index: number, total: number) => void;
}

/**
 * 顺序执行一个 phase × arm 的冻结计划，并把每条记录立即追加到磁盘。
 *
 * 关键约束：任务失败不会被捕获后换一条重跑。只有 arm 抛到 runner 层的异常会被记成
 * 「基础设施」失败并继续下一条；该记录仍然保留在最终产物里。
 */
export async function runS5Phase(options: S5PhaseRunOptions): Promise<{
  outputDir: string;
  records: BenchRunRecord[];
  summary: BenchSummary;
}> {
  await mkdir(options.outputDir, { recursive: true });
  await writeFile(
    join(options.outputDir, "manifest.json"),
    `${JSON.stringify(options.manifest, null, 2)}\n`,
    "utf8",
  );
  await writeFile(join(options.outputDir, "runs.jsonl"), "", "utf8");

  const taskById = new Map(options.tasks.map((task) => [task.id, task]));
  const plan = jobsForArm(options.jobs, options.arm);
  for (const job of plan) {
    if (!taskById.has(job.taskId)) throw new Error(`phase ${options.phase} 缺少任务 ${job.taskId}`);
  }

  if (options.warmup !== false) {
    const warmup = plan[0];
    if (!warmup) throw new Error(`phase ${options.phase} / ${options.arm} 没有可运行任务`);
    const task = taskById.get(warmup.taskId)!;
    const record = await options.execute(task, 0);
    if (!record.success) {
      throw new Error(`warm-up 失败（${task.id}）：${record.failures.join(" | ") || "未知原因"}`);
    }
  }

  const records: BenchRunRecord[] = [];
  for (const job of plan) {
    const task = taskById.get(job.taskId)!;
    let record: BenchRunRecord;
    try {
      record = await options.execute(task, job.repeat);
    } catch (error) {
      record = infrastructureFailure({
        task,
        arm: options.arm,
        repeat: job.repeat,
        manifestHash: options.manifestHash,
        error,
      });
    }
    records.push(record);
    await appendFile(join(options.outputDir, "runs.jsonl"), `${serializeRun(record)}\n`, "utf8");
    options.onRecord?.(record, records.length, plan.length);
  }

  const written = await writeBenchmarkResults({
    records,
    manifest: options.manifest,
    outputDir: options.outputDir,
  });
  return { outputDir: written.outputDir, records, summary: written.summary };
}
