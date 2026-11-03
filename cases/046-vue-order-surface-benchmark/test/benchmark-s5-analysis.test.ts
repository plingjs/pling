// @vitest-environment node

import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CORE_TASK_IDS } from "../benchmark/tasks";
import { readBenchmarkResults } from "../benchmark/harness/result-file";
import { SAFETY_REPLAY_TASK_IDS } from "../benchmark/harness/plan";
import { evaluateG2 } from "../benchmark/harness/scoring";
import { validateComparableManifests, writeS5Report } from "../benchmark/harness/s5-report";

const ROOT = process.cwd();
const enabled = process.env.PLING_BENCH_ANALYZE === "1";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`缺少 ${name}`);
  return value;
}

describe.skipIf(!enabled)("BENCH-01 S5 离线聚合", () => {
  it(
    "读取四条结果，校验两臂条件，生成 G2 报告",
    async () => {
      const directories = {
        surfaceConfirmatory: required("PLING_BENCH_SURFACE_CONFIRMATORY"),
        domConfirmatory: required("PLING_BENCH_DOM_CONFIRMATORY"),
        surfaceSafety: required("PLING_BENCH_SURFACE_SAFETY"),
        domSafety: required("PLING_BENCH_DOM_SAFETY"),
      };
      const surfaceConfirmatory = await readBenchmarkResults(directories.surfaceConfirmatory);
      const domConfirmatory = await readBenchmarkResults(directories.domConfirmatory);
      const surfaceSafety = await readBenchmarkResults(directories.surfaceSafety);
      const domSafety = await readBenchmarkResults(directories.domSafety);

      validateComparableManifests(surfaceConfirmatory.manifest, domConfirmatory.manifest, "confirmatory");
      validateComparableManifests(surfaceSafety.manifest, domSafety.manifest, "safety");

      const confirmatoryRecords = [...surfaceConfirmatory.records, ...domConfirmatory.records];
      const safetyRecords = [...surfaceSafety.records, ...domSafety.records];
      const evaluation = evaluateG2({
        confirmatoryRecords,
        safetyRecords,
        coreTaskIds: CORE_TASK_IDS,
        safetyTaskIds: SAFETY_REPLAY_TASK_IDS,
      });
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
      const outputDir =
        process.env.PLING_BENCH_S5_REPORT_DIR?.trim() || join(ROOT, "benchmark", "results", `${stamp}-s5-analysis`);
      const reportPath = await writeS5Report(outputDir, {
        surfaceConfirmatory: surfaceConfirmatory.manifest,
        domConfirmatory: domConfirmatory.manifest,
        surfaceSafety: surfaceSafety.manifest,
        domSafety: domSafety.manifest,
        confirmatoryRecords,
        safetyRecords,
        evaluation,
        directories,
      });

      console.log(`[BENCH-01] S5 报告写入 ${reportPath}`);
      console.log(`[BENCH-01] G2 ${evaluation.passed ? "PASS" : "FAIL"}`);
      for (const check of evaluation.checks) {
        console.log(
          `[BENCH-01] ${check.passed ? "PASS" : "FAIL"} ${check.id}: ${check.actual} (${check.required})`,
        );
      }

      expect(confirmatoryRecords).toHaveLength(120);
      expect(safetyRecords).toHaveLength(80);
    },
    120_000,
  );
});
