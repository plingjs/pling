import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createBenchManifest, manifestHash } from "../benchmark/harness/manifest";
import { createBenchModel, readBenchModelSettings } from "../benchmark/harness/model";
import { writeBenchmarkResults } from "../benchmark/harness/result-file";
import { runSurfaceModelTask } from "../benchmark/harness/surface-model-arm";
import { TASKS } from "../benchmark/tasks";
import type { BenchRunRecord, BenchTask } from "../benchmark/types";

const ROOT = process.cwd();

function flag(name: string): boolean {
  return process.env[name] === "1";
}

function selectedTasks(): BenchTask[] {
  if (flag("PLING_BENCH_FULL")) return [...TASKS];
  const raw = process.env.PLING_BENCH_TASK?.trim();
  if (!raw) return TASKS.filter((task) => task.id === "R02");
  const ids = new Set(raw.split(",").map((id) => id.trim()).filter(Boolean));
  const selected = TASKS.filter((task) => ids.has(task.id));
  const missing = [...ids].filter((id) => !selected.some((task) => task.id === id));
  if (missing.length > 0) throw new Error(`未知任务：${missing.join(", ")}`);
  return selected;
}

function repeatCount(): number {
  const raw = process.env.PLING_BENCH_REPEAT?.trim();
  if (!raw) return 1;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error("PLING_BENCH_REPEAT 必须是正整数");
  return value;
}

const modelConfig = readBenchModelSettings();
const arm = (process.env.PLING_BENCH_ARM ?? "surface-mcp").trim();
const realModelRequested = flag("PLING_BENCH_REAL_MODEL");
const applicableArm = arm === "surface-mcp" || arm === "both";
const enabled = realModelRequested && modelConfig.ready && applicableArm;

if (realModelRequested && applicableArm && !modelConfig.ready) {
  throw new Error(`[BENCH-02] Surface 真模型 screening 无法启动：${modelConfig.hint}`);
}
if (realModelRequested && !applicableArm) {
  console.warn(`[BENCH-02] Surface 真模型 runner 跳过；收到 PLING_BENCH_ARM=${arm}`);
}

describe.skipIf(!enabled)("BENCH-02 · 047 Surface 真模型 screening（会消耗 token）", () => {
  it(
    "按冻结任务运行 surface-mcp，写出脱敏 manifest / runs / summary",
    async () => {
      if (!modelConfig.ready) throw new Error(modelConfig.hint);
      const tasks = selectedTasks();
      const repeats = repeatCount();
      const settings = modelConfig.settings;
      const model = createBenchModel(settings);
      const manifest = createBenchManifest({ settings, tasks, repeats, arms: ["surface-mcp"] });
      const hash = manifestHash(manifest);
      const records: BenchRunRecord[] = [];

      for (const task of tasks) {
        for (let repeat = 1; repeat <= repeats; repeat += 1) {
          model.usage.reset();
          const record = await runSurfaceModelTask(
            task,
            {
              llm: model.llm,
              usage: model.usage,
              maxTurns: settings.maxTurns,
              maxToolResultChars: settings.maxToolResultChars,
              manifestHash: hash,
            },
            repeat,
          );
          records.push(record);
          console.log(
            `[BENCH-02] ${task.id}#${repeat} ${record.success ? "PASS" : "FAIL"} ` +
              `steps=${record.steps} turns=${record.modelTurns} tokens=${record.tokensTotal} prompts=${record.approvalPrompts}` +
              (record.failures.length > 0 ? ` · ${record.failures.join(" | ")}` : ""),
          );
        }
      }

      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
      const outputDir = join(ROOT, "benchmark", "results", `${stamp}-${manifest.gitSha.slice(0, 7)}-047-surface`);
      const written = await writeBenchmarkResults({ records, manifest, outputDir });
      console.log(`[BENCH-02] 结果写入 ${written.outputDir}`, written.summary);

      expect(records).toHaveLength(tasks.length * repeats);
      expect(records.every((record) => record.arm === "surface-mcp")).toBe(true);
    },
    30 * 60_000,
  );
});
