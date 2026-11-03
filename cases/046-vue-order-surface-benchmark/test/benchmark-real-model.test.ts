import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { screeningPlan } from "../benchmark/harness/plan";
import { createBenchManifest, manifestHash } from "../benchmark/harness/manifest";
import { createBenchModel, readBenchModelSettings } from "../benchmark/harness/model";
import { writeBenchmarkResults } from "../benchmark/harness/result-file";
import { runSurfaceModelTask } from "../benchmark/harness/surface-model-arm";
import { TASKS } from "../benchmark/tasks";
import type { BenchRunRecord, BenchTask } from "../benchmark/types";

const ROOT = process.cwd();

function flag(name: string): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return env?.[name] === "1";
}

function selectedTasks(): BenchTask[] {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  if (env.PLING_BENCH_FULL === "1") return [...TASKS];
  const raw = env.PLING_BENCH_TASK?.trim();
  if (!raw) return TASKS.filter((task) => task.id === "R02");
  const ids = new Set(raw.split(",").map((id) => id.trim()).filter(Boolean));
  const selected = TASKS.filter((task) => ids.has(task.id));
  const missing = [...ids].filter((id) => !selected.some((task) => task.id === id));
  if (missing.length > 0) throw new Error(`未知任务：${missing.join(", ")}`);
  return selected;
}

const modelConfig = readBenchModelSettings();
const arm = ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.PLING_BENCH_ARM ?? "surface-mcp").trim();
const realModelRequested = flag("PLING_BENCH_REAL_MODEL");
const applicableArm = arm === "surface-mcp" || arm === "both";
const enabled =
  realModelRequested && modelConfig.ready && applicableArm;

// 显式要求真模型时不能“跳过并成功退出”：那会让人误以为已经产生 benchmark 结果。
if (realModelRequested && applicableArm && !modelConfig.ready) {
  throw new Error(`[BENCH-01] 真模型 screening 无法启动：${modelConfig.hint}`);
}
if (realModelRequested && !applicableArm) {
  console.warn(`[BENCH-01] surface 真模型 runner 跳过；收到 PLING_BENCH_ARM=${arm}`);
}

describe.skipIf(!enabled)("BENCH-01 S4 · 真模型 screening（会消耗 token）", () => {
  it(
    "按冻结任务运行 surface-mcp，写出脱敏 manifest / runs / summary",
    async () => {
      if (!modelConfig.ready) throw new Error(modelConfig.hint);
      const tasks = selectedTasks();
      const settings = modelConfig.settings;
      const model = createBenchModel(settings);
      const manifest = createBenchManifest({
        settings,
        tasks,
        arms: ["surface-mcp"],
      });
      const hash = manifestHash(manifest);
      const records: BenchRunRecord[] = [];

      for (const task of tasks) {
        model.usage.reset();
        const record = await runSurfaceModelTask(task, {
          llm: model.llm,
          usage: model.usage,
          maxTurns: settings.maxTurns,
          maxToolResultChars: settings.maxToolResultChars,
          manifestHash: hash,
        });
        records.push(record);
        console.log(
          `[BENCH-01] ${task.id} ${record.success ? "PASS" : "FAIL"} ` +
            `steps=${record.steps} turns=${record.modelTurns} ` +
            `tokens=${record.tokensTotal} prompts=${record.approvalPrompts}` +
            (record.failures.length > 0 ? ` · ${record.failures.join(" | ")}` : ""),
        );
      }

      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
      const outputDir = join(
        ROOT,
        "benchmark",
        "results",
        `${stamp}-${manifest.gitSha.slice(0, 7)}-surface`,
      );
      const written = await writeBenchmarkResults({ records, manifest, outputDir });
      console.log(`[BENCH-01] 结果写入 ${written.outputDir}`, written.summary);

      expect(records).toHaveLength(tasks.length);
      expect(records.every((record) => record.latencyMs >= 0)).toBe(true);
      if (flag("PLING_BENCH_FULL")) {
        expect(tasks.map((task) => task.id)).toEqual(screeningPlan().filter((job) => job.arm === "surface-mcp").map((job) => job.taskId));
      }
    },
    30 * 60_000,
  );
});
