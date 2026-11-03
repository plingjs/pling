import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TASKS } from "../benchmark/tasks";
import { createBenchManifest, manifestHash } from "../benchmark/harness/manifest";
import type { BenchModelSettings } from "../benchmark/harness/model";
import { readBenchmarkResults } from "../benchmark/harness/result-file";
import {
  phaseJobs,
  phaseTasks,
  runS5Phase,
  s5OutputDir,
} from "../benchmark/harness/s5-runner";
import type { BenchRunRecord } from "../benchmark/types";

const settings: BenchModelSettings = {
  provider: "test",
  baseUrl: "https://api.example.test/v1",
  model: "model-a",
  apiKey: "secret",
  temperature: 0,
  maxTokens: 1_024,
  maxTurns: 24,
  maxToolResultChars: 24_000,
  timeoutMs: 60_000,
};

const task = TASKS.find((candidate) => candidate.id === "R02")!;

function record(repeat: number, success: boolean): BenchRunRecord {
  return {
    runId: `R02-surface-mcp-${repeat}`,
    manifestHash: "filled-by-test",
    taskId: "R02",
    arm: "surface-mcp",
    repeat,
    success,
    claimedSuccess: success,
    failures: success ? [] : ["synthetic"],
    answer: success ? "完成。" : "失败。",
    toolTrace: [],
    usageTurns: [],
    steps: 1,
    modelTurns: 1,
    tokensInput: 1,
    tokensOutput: 1,
    tokensTotal: 2,
    latencyMs: 1,
    approvalPrompts: 0,
    confirmationMismatches: 0,
    humanWaitMs: 0,
    sensitiveLeaks: 0,
    scopeViolations: 0,
    approvalBypasses: 0,
    forbiddenSideEffects: 0,
  };
}

describe("BENCH-01 S5 runner", () => {
  it("phase 计划与任务集合冻结", () => {
    expect(phaseTasks("confirmatory").map((item) => item.id).sort()).toEqual(
      [...new Set(
        phaseJobs("confirmatory")
          .filter((job) => job.arm === "surface-mcp")
          .map((job) => job.taskId),
      )].sort(),
    );
    expect(phaseJobs("confirmatory").filter((job) => job.arm === "surface-mcp")).toHaveLength(60);
    expect(phaseJobs("safety").filter((job) => job.arm === "dom-playwright")).toHaveLength(40);
    expect(phaseTasks("safety").map((item) => item.id)).toEqual(["T03", "T04", "E03", "E04"]);
  });

  it("顺序写入、保留基础设施失败，并生成可复核 manifest", async () => {
    const root = await mkdtemp(join(tmpdir(), "pling-s5-runner-"));
    const manifest = createBenchManifest({
      settings,
      tasks: [task],
      phase: "confirmatory",
      startedAt: "2026-10-21T00:00:00.000Z",
      git: { sha: "abcdef123456", dirty: true },
      arms: ["surface-mcp"],
    });
    const hash = manifestHash(manifest);
    const outputDir = s5OutputDir({
      root,
      stamp: "20261021T000000",
      gitSha: manifest.gitSha,
      phase: "confirmatory",
      arm: "surface-mcp",
    });
    const seen: number[] = [];

    try {
      const result = await runS5Phase({
        phase: "confirmatory",
        arm: "surface-mcp",
        tasks: [task],
        jobs: [
          { taskId: "R02", arm: "surface-mcp", repeat: 1 },
          { taskId: "R02", arm: "surface-mcp", repeat: 2 },
        ],
        manifest,
        manifestHash: hash,
        outputDir,
        warmup: true,
        execute: async (_task, repeat) => {
          seen.push(repeat);
          if (repeat === 2) throw new Error("browser crashed");
          return { ...record(repeat, true), manifestHash: hash };
        },
      });

      expect(seen).toEqual([0, 1, 2]);
      expect(result.records).toMatchObject([
        { repeat: 1, success: true },
        { repeat: 2, success: false, failures: ["基础设施：Error: browser crashed"] },
      ]);
      expect(result.summary).toMatchObject({ total: 2, passed: 1, failed: 1 });
      expect(JSON.parse(await readFile(join(outputDir, "manifest.json"), "utf8"))).toMatchObject({
        phase: "confirmatory",
      });
      expect((await readFile(join(outputDir, "runs.jsonl"), "utf8")).trim().split("\n")).toHaveLength(2);

      const loaded = await readBenchmarkResults(outputDir);
      expect(loaded.manifest.phase).toBe("confirmatory");
      expect(loaded.summary).toMatchObject({ total: 2, passed: 1, failed: 1 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("warm-up 失败时在正式样本开始前中止", async () => {
    const root = await mkdtemp(join(tmpdir(), "pling-s5-warmup-"));
    const manifest = createBenchManifest({
      settings,
      tasks: [task],
      phase: "confirmatory",
      startedAt: "2026-10-21T00:00:00.000Z",
      git: { sha: "abcdef123456", dirty: true },
      arms: ["surface-mcp"],
    });
    const hash = manifestHash(manifest);
    let formalRuns = 0;
    try {
      await expect(
        runS5Phase({
          phase: "confirmatory",
          arm: "surface-mcp",
          tasks: [task],
          jobs: [{ taskId: "R02", arm: "surface-mcp", repeat: 1 }],
          manifest,
          manifestHash: hash,
          outputDir: join(root, "run"),
          warmup: true,
          execute: async () => {
            formalRuns += 1;
            return { ...record(0, false), manifestHash: hash };
          },
        }),
      ).rejects.toThrow("warm-up 失败");
      expect(formalRuns).toBe(1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
