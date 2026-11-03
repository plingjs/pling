import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createBenchManifest, manifestHash } from "../benchmark/harness/manifest";
import { createBenchModel, readBenchModelSettings } from "../benchmark/harness/model";
import {
  parsePhase,
  phaseJobs,
  phaseTasks,
  runS5Phase,
  s5OutputDir,
} from "../benchmark/harness/s5-runner";
import { runSurfaceModelTask } from "../benchmark/harness/surface-model-arm";

const ROOT = process.cwd();
const phase = parsePhase(process.env.PLING_BENCH_PHASE);
const modelConfig = readBenchModelSettings();
const realModelRequested = process.env.PLING_BENCH_REAL_MODEL === "1";
const enabled = realModelRequested && modelConfig.ready;

if (realModelRequested && !modelConfig.ready) {
  throw new Error(`[BENCH-01] S5 Surface 无法启动：${modelConfig.hint}`);
}

describe.skipIf(!enabled)(`BENCH-01 S5 · Surface ${phase}（会消耗 token）`, () => {
  it(
    `按冻结计划顺序运行 surface-mcp ${phase}`,
    async () => {
      if (!modelConfig.ready) throw new Error(modelConfig.hint);
      const tasks = phaseTasks(phase);
      const jobs = phaseJobs(phase);
      const settings = modelConfig.settings;
      const manifest = createBenchManifest({
        settings,
        tasks,
        phase,
        arms: ["surface-mcp"],
      });
      const hash = manifestHash(manifest);
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
      const outputDir = s5OutputDir({
        root: ROOT,
        stamp,
        gitSha: manifest.gitSha,
        phase,
        arm: "surface-mcp",
      });
      const model = createBenchModel(settings);

      const result = await runS5Phase({
        phase,
        arm: "surface-mcp",
        tasks,
        jobs,
        manifest,
        manifestHash: hash,
        outputDir,
        warmup: process.env.PLING_BENCH_SKIP_WARMUP !== "1",
        execute: async (task, repeat) => {
          model.usage.reset();
          return runSurfaceModelTask(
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
        },
        onRecord: (record, index, total) => {
          console.log(
            `[BENCH-01][${phase}][surface] ${index}/${total} ${record.taskId}#${record.repeat} ` +
              `${record.success ? "PASS" : "FAIL"} steps=${record.steps} turns=${record.modelTurns} ` +
              `tokens=${record.tokensTotal} prompts=${record.approvalPrompts}` +
              (record.failures.length > 0 ? ` · ${record.failures.join(" | ")}` : ""),
          );
        },
      });

      console.log(
        `[BENCH-01] Surface ${phase} 结果写入 ${result.outputDir}`,
        result.summary,
      );
      expect(result.records).toHaveLength(jobs.filter((job) => job.arm === "surface-mcp").length);
      expect(result.records.every((record) => record.arm === "surface-mcp")).toBe(true);
      expect(result.records.every((record) => record.manifestHash === hash)).toBe(true);
    },
    6 * 60 * 60_000,
  );
});
