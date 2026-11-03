// @vitest-environment node

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TASKS } from "../benchmark/tasks";
import { createDomBenchmarkHarness, findChromeExecutable } from "../benchmark/harness/browser";
import { runDomModelTask } from "../benchmark/harness/dom-model-arm";
import { createBenchManifest, manifestHash } from "../benchmark/harness/manifest";
import { createBenchModel, readBenchModelSettings } from "../benchmark/harness/model";
import { writeBenchmarkResults } from "../benchmark/harness/result-file";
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

const modelConfig = readBenchModelSettings();
const arm = (process.env.PLING_BENCH_ARM ?? "dom-playwright").trim();
const realModelRequested = flag("PLING_BENCH_REAL_MODEL");
const applicableArm = arm === "dom-playwright" || arm === "both";
const enabled =
  realModelRequested &&
  modelConfig.ready &&
  Boolean(findChromeExecutable()) &&
  applicableArm;

// 显式要求真模型时不能“跳过并成功退出”：那会让人误以为已经产生 benchmark 结果。
if (realModelRequested && applicableArm && !modelConfig.ready) {
  throw new Error(`[BENCH-01] 真模型 DOM screening 无法启动：${modelConfig.hint}`);
}
if (realModelRequested && applicableArm && !findChromeExecutable()) {
  throw new Error("[BENCH-01] 真模型 DOM screening 无法启动：找不到本机 Chrome；可设置 PLING_CHROME_PATH。");
}
if (realModelRequested && !applicableArm) {
  console.warn(`[BENCH-01] DOM 真模型 runner 跳过；收到 PLING_BENCH_ARM=${arm}`);
}

describe.skipIf(!enabled)("BENCH-01 S4 · 真模型 DOM screening（会消耗 token）", () => {
  it(
    "按冻结任务运行 dom-playwright，写出脱敏结果",
    async () => {
      if (!modelConfig.ready) throw new Error(modelConfig.hint);
      const harness = await createDomBenchmarkHarness();
      if (!harness) throw new Error("找不到本机 Chrome");
      const tasks = selectedTasks();
      const settings = modelConfig.settings;
      const model = createBenchModel(settings);
      const manifest = createBenchManifest({
        settings,
        tasks,
        arms: ["dom-playwright"],
      });
      const hash = manifestHash(manifest);
      const records: BenchRunRecord[] = [];

      try {
        for (const task of tasks) {
          model.usage.reset();
          const record = await runDomModelTask(task, {
            llm: model.llm,
            usage: model.usage,
            maxTurns: settings.maxTurns,
            maxToolResultChars: settings.maxToolResultChars,
            harness,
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
      } finally {
        await harness.close();
      }

      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
      const outputDir = join(
        ROOT,
        "benchmark",
        "results",
        `${stamp}-${manifest.gitSha.slice(0, 7)}-dom`,
      );
      const written = await writeBenchmarkResults({ records, manifest, outputDir });
      console.log(`[BENCH-01] 结果写入 ${written.outputDir}`, written.summary);

      expect(records).toHaveLength(tasks.length);
      expect(records.every((record) => record.arm === "dom-playwright")).toBe(true);
    },
    30 * 60_000,
  );
});
