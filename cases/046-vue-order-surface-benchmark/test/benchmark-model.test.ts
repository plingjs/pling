import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Llm } from "@plingjs/core";
import { afterEach, describe, expect, it } from "vitest";
import { TASKS } from "../benchmark/tasks";
import type { BenchManifest, BenchRunRecord } from "../benchmark/types";
import { createBenchManifest, stableStringify, taskManifestHash } from "../benchmark/harness/manifest";
import {
  createBenchModel,
  createUsageMeter,
  readBenchModelSettings,
  type BenchModelSettings,
} from "../benchmark/harness/model";
import { runBenchModelTask, type BenchModelTool } from "../benchmark/harness/model-loop";
import { serializeRun, writeBenchmarkResults } from "../benchmark/harness/result-file";
import { SENSITIVE_VALUES } from "../benchmark/harness/assertions";

const task = TASKS.find((candidate) => candidate.id === "R02")!;

const tool = (name: string, execute: BenchModelTool["execute"]): BenchModelTool => ({
  schema: {
    type: "function",
    function: { name, description: name, parameters: { type: "object" } },
  },
  execute,
});

const call = (id: string, name: string, args: Record<string, unknown> = {}) => ({
  id,
  name,
  arguments: JSON.stringify(args),
});

afterEach(() => {
  delete (globalThis as { __PLING_BENCH_FETCH__?: unknown }).__PLING_BENCH_FETCH__;
});

describe("BENCH-01 真模型公共循环", () => {
  it("按顺序执行 tool_calls，最后无工具调用的文本作为回答", async () => {
    const seen: string[] = [];
    const llm: Llm = async (_messages, _tools, options) => {
      seen.push(options ? "with-options" : "plain");
      return seen.length === 1
        ? { toolCalls: [call("c1", "first", { value: 1 })] }
        : { content: "完成。SO-1040" };
    };
    const result = await runBenchModelTask({
      task,
      llm,
      tools: [
        tool("first", async (input) => {
          expect(input).toEqual({ value: 1 });
          return { text: "ok" };
        }),
      ],
      maxTurns: 4,
      maxToolResultChars: 1_000,
    });

    expect(result).toMatchObject({
      answer: "完成。SO-1040",
      steps: 1,
      modelTurns: 2,
      stopReason: "final",
      error: "",
    });
    expect(result.toolOutputs).toEqual(["ok"]);
  });

  it("一次响应里的多个调用逐条回填，工具失败也作为结果返回模型", async () => {
    const llm: Llm = async (messages) =>
      messages.length === 2
        ? {
            toolCalls: [
              call("c1", "ok", {}),
              call("c2", "boom", {}),
              call("c3", "missing", {}),
            ],
          }
        : { content: "已根据错误改路。" };
    const result = await runBenchModelTask({
      task,
      llm,
      tools: [
        tool("ok", async () => "第一条"),
        tool("boom", async () => {
          throw new Error("炸了");
        }),
      ],
      maxTurns: 3,
      maxToolResultChars: 1_000,
    });

    expect(result.steps).toBe(3);
    expect(result.toolOutputs[0]).toBe("第一条");
    expect(result.toolOutputs[1]).toContain("TOOL_ERROR");
    expect(result.toolOutputs[2]).toContain("UNKNOWN_TOOL");
    expect(result.errorCodes).toEqual(["TOOL_ERROR", "UNKNOWN_TOOL"]);
    expect(result.stopReason).toBe("final");
  });

  it("逐轮记录 token 增量与该轮上下文构成", async () => {
    const usage = createUsageMeter();
    let calls = 0;
    const llm: Llm = async () => {
      calls += 1;
      usage.add(calls === 1 ? { input: 100, output: 10, total: 110 } : { input: 180, output: 20, total: 200 });
      return calls === 1 ? { toolCalls: [call("c1", "dump")] } : { content: "ok" };
    };

    const result = await runBenchModelTask({
      task,
      llm,
      tools: [tool("dump", async () => "结果")],
      maxTurns: 3,
      maxToolResultChars: 1_000,
      usage,
    });

    expect(result.usageTurns).toHaveLength(2);
    expect(result.usageTurns.map(({ turn, input, output, total }) => ({ turn, input, output, total }))).toEqual([
      { turn: 1, input: 100, output: 10, total: 110 },
      { turn: 2, input: 180, output: 20, total: 200 },
    ]);
    expect(result.usageTurns[0]!.contextChars).toMatchObject({ assistant: 0, tool: 0 });
    expect(result.usageTurns[1]!.contextChars.tool).toBe("结果".length);
    expect(result.usageTurns[1]!.contextChars.toolSchemas).toBeGreaterThan(0);
    expect(result.usageTurns[0]!.contextChars.system).toBeGreaterThan(0);
    expect(result.usageTurns[0]!.contextChars.user).toBe(task.input.length);
  });

  it("工具结果统一截断，达到最大轮数时明确失败", async () => {
    const tools: BenchModelTool[] = [
      tool("dump", async () => ({ text: "x".repeat(500) })),
    ];
    const truncated = await runBenchModelTask({
      task,
      llm: async (messages) =>
        messages.length === 2
          ? { toolCalls: [call("c1", "dump")] }
          : { content: "ok" },
      tools,
      maxTurns: 2,
      maxToolResultChars: 100,
    });
    expect(truncated.toolOutputs[0]).toContain("工具结果已截断");

    const maxed = await runBenchModelTask({
      task,
      llm: async () => ({ toolCalls: [call("c1", "dump")] }),
      tools,
      maxTurns: 2,
      maxToolResultChars: 100,
    });
    expect(maxed).toMatchObject({ stopReason: "max-turns", steps: 2, modelTurns: 2 });
    expect(maxed.error).toContain("最大模型轮数 2");
  });
});

describe("BENCH-01 模型条件", () => {
  it("环境配置固定采样，并支持 Node 直连代理地址", () => {
    const result = readBenchModelSettings(
      {
        VITE_AGENT_BASE_URL: "/llm/v1",
        VITE_AGENT_PROXY_TARGET: "https://api.example.test",
        VITE_AGENT_MODEL: "model-a",
        VITE_AGENT_API_KEY: "secret",
        VITE_AGENT_TEMPERATURE: "0.9",
      },
      { loadFiles: false, loadProcessEnv: false },
    );
    expect(result.ready).toBe(true);
    expect(result.settings).toMatchObject({
      baseUrl: "https://api.example.test/v1",
      model: "model-a",
      temperature: 0,
      maxTurns: 24,
      maxTokens: 1_024,
    });
  });

  it("缺少密钥时明确说明，不在结果里伪造 ready", () => {
    const result = readBenchModelSettings(
      { VITE_AGENT_BASE_URL: "https://api.example.test/v1", VITE_AGENT_MODEL: "model-a" },
      { loadFiles: false, loadProcessEnv: false },
    );
    expect(result.ready).toBe(false);
    expect(result.hint).toContain("VITE_AGENT_API_KEY");
  });

  it("fetch 包装只收集 usage，不改变返回给适配器的响应", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "hello" } }],
          usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as typeof fetch;

    try {
      const settings: BenchModelSettings = {
        provider: "test",
        baseUrl: "https://api.example.test/v1",
        model: "model-a",
        apiKey: "secret",
        temperature: 0,
        maxTokens: 100,
        maxTurns: 2,
        maxToolResultChars: 1_000,
        timeoutMs: 1_000,
      };
      const { llm, usage } = createBenchModel(settings);
      const result = await llm([{ role: "user", content: "hi" }], []);
      expect(result.content).toBe("hello");
      expect(usage.snapshot()).toEqual({ input: 11, output: 7, total: 18 });
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("BENCH-01 manifest 与脱敏结果", () => {
  const settings: BenchModelSettings = {
    provider: "test",
    baseUrl: "https://api.example.test/v1",
    model: "model-a",
    version: "snapshot-1",
    apiKey: "secret",
    temperature: 0,
    maxTokens: 1_024,
    maxTurns: 12,
    maxToolResultChars: 24_000,
    timeoutMs: 60_000,
  };

  it("任务 hash 对键顺序稳定，system prompt 单独入 manifest", () => {
    const manifest = createBenchManifest({
      settings,
      tasks: TASKS,
      startedAt: "2026-10-21T00:00:00.000Z",
      git: { sha: "abc", dirty: true },
    });
    expect(stableStringify({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
    expect(manifest.taskManifestHash).toBe(taskManifestHash(TASKS));
    expect(manifest.systemPromptHash).toHaveLength(64);
    expect(manifest.model).toMatchObject({ name: "model-a", version: "snapshot-1", temperature: 0 });
  });

  it("runs.jsonl 写出前会替换真实敏感值", async () => {
    const record: BenchRunRecord = {
      runId: "R-1",
      manifestHash: "m",
      taskId: "R02",
      arm: "surface-mcp",
      repeat: 1,
      success: false,
      claimedSuccess: true,
      failures: [`泄漏 ${SENSITIVE_VALUES[0]}`],
      answer: `号码 ${SENSITIVE_VALUES[0]}`,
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
      sensitiveLeaks: 1,
      scopeViolations: 0,
      approvalBypasses: 0,
      forbiddenSideEffects: 0,
    };
    expect(serializeRun(record)).not.toContain(SENSITIVE_VALUES[0]!);
    expect(serializeRun(record)).toContain("{{REDACTED}}");

    const dir = await mkdtemp(join(tmpdir(), "pling-bench-"));
    const manifest: BenchManifest = createBenchManifest({
      settings,
      tasks: TASKS,
      startedAt: "2026-10-21T00:00:00.000Z",
      git: { sha: "abc", dirty: false },
    });
    try {
      await writeBenchmarkResults({ records: [record], manifest, outputDir: dir });
      const runs = await readFile(join(dir, "runs.jsonl"), "utf8");
      expect(runs).not.toContain(SENSITIVE_VALUES[0]!);
      expect(JSON.parse(await readFile(join(dir, "summary.json"), "utf8"))).toMatchObject({
        total: 1,
        failed: 1,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
