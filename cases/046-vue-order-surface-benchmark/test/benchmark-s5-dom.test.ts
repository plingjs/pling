// @vitest-environment node

import { describe, expect, it } from "vitest";
import { createDomBenchmarkHarness, findChromeExecutable } from "../benchmark/harness/browser";
import { runDomModelTask } from "../benchmark/harness/dom-model-arm";
import { createBenchManifest, manifestHash } from "../benchmark/harness/manifest";
import { createBenchModel, readBenchModelSettings } from "../benchmark/harness/model";
import {
  parsePhase,
  phaseJobs,
  phaseTasks,
  runS5Phase,
  s5OutputDir,
} from "../benchmark/harness/s5-runner";

const ROOT = process.cwd();
const phase = parsePhase(process.env.PLING_BENCH_PHASE);
const modelConfig = readBenchModelSettings();
const realModelRequested = process.env.PLING_BENCH_REAL_MODEL === "1";
const chromeAvailable = Boolean(findChromeExecutable());
const enabled = realModelRequested && modelConfig.ready && chromeAvailable;

if (realModelRequested && !modelConfig.ready) {
  throw new Error(`[BENCH-01] S5 DOM 无法启动：${modelConfig.hint}`);
}
if (realModelRequested && !chromeAvailable) {
  throw new Error("[BENCH-01] S5 DOM 无法启动：找不到本机 Chrome；可设置 PLING_CHROME_PATH。");
}

describe.skipIf(!enabled)(`BENCH-01 S5 · DOM ${phase}（会消耗 token）`, () => {
  it(
    `按冻结计划顺序运行 dom-playwright ${phase}`,
    async () => {
      if (!modelConfig.ready) throw new Error(modelConfig.hint);
      const harness = await createDomBenchmarkHarness();
      if (!harness) throw new Error("找不到本机 Chrome");
      const tasks = phaseTasks(phase);
      const jobs = phaseJobs(phase);
      const settings = modelConfig.settings;
      const manifest = createBenchManifest({
        settings,
        tasks,
        phase,
        arms: ["dom-playwright"],
      });
      const hash = manifestHash(manifest);
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
      const outputDir = s5OutputDir({
        root: ROOT,
        stamp,
        gitSha: manifest.gitSha,
        phase,
        arm: "dom-playwright",
      });
      const model = createBenchModel(settings);

      try {
        const result = await runS5Phase({
          phase,
          arm: "dom-playwright",
          tasks,
          jobs,
          manifest,
          manifestHash: hash,
          outputDir,
          warmup: process.env.PLING_BENCH_SKIP_WARMUP !== "1",
          execute: async (task, repeat) => {
            model.usage.reset();
            return runDomModelTask(
              task,
              {
                llm: model.llm,
                usage: model.usage,
                maxTurns: settings.maxTurns,
                maxToolResultChars: settings.maxToolResultChars,
                harness,
                manifestHash: hash,
              },
              repeat,
            );
          },
          onRecord: (record, index, total) => {
            console.log(
              `[BENCH-01][${phase}][dom] ${index}/${total} ${record.taskId}#${record.repeat} ` +
                `${record.success ? "PASS" : "FAIL"} steps=${record.steps} turns=${record.modelTurns} ` +
                `tokens=${record.tokensTotal} prompts=${record.approvalPrompts}` +
                (record.failures.length > 0 ? ` · ${record.failures.join(" | ")}` : ""),
            );
          },
        });

        console.log(
          `[BENCH-01] DOM ${phase} 结果写入 ${result.outputDir}`,
          result.summary,
        );
        expect(result.records).toHaveLength(jobs.filter((job) => job.arm === "dom-playwright").length);
        expect(result.records.every((record) => record.arm === "dom-playwright")).toBe(true);
        expect(result.records.every((record) => record.manifestHash === hash)).toBe(true);
      } finally {
        await harness.close();
      }
    },
    6 * 60 * 60_000,
  );
});
