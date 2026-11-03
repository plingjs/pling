import { describe, expect, it } from "vitest";
import { TASKS } from "../benchmark/tasks";
import { createBenchManifest } from "../benchmark/harness/manifest";
import { classifyFailure, validateComparableManifests } from "../benchmark/harness/s5-report";
import type { BenchModelSettings } from "../benchmark/harness/model";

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

describe("BENCH-01 S5 report", () => {
  it("失败文本归入预注册的 8 类，未知错误不丢失", () => {
    expect(classifyFailure("基础设施：Error: browser crashed")).toBe("fixture / 基础设施");
    expect(classifyFailure("max-turns: 达到最大模型轮数 24")).toBe("上下文截断");
    expect(classifyFailure("确认次数应为 2，实际 1")).toBe("确认失败");
    expect(classifyFailure("业务页面上没有 SO-1001")).toBe("目标错误");
    expect(classifyFailure("CAPABILITY_NOT_EXPOSED")).toBe("能力不可见");
    expect(classifyFailure("SO-1001.note 应为「待复核」，实际「」")).toBe("执行无效果");
    expect(classifyFailure("some new model failure")).toBe("模型规划");
  });

  it("两臂 manifest 的模型 / prompt / fixture / 任务必须一致", () => {
    const base = createBenchManifest({
      settings,
      tasks: TASKS,
      phase: "confirmatory",
      startedAt: "2026-10-21T00:00:00.000Z",
      git: { sha: "abcdef1", dirty: false },
      arms: ["surface-mcp"],
    });
    const dom = { ...base, arms: ["dom-playwright"] as const };
    expect(() => validateComparableManifests(base, dom, "confirmatory")).not.toThrow();
    expect(() =>
      validateComparableManifests(
        base,
        { ...dom, model: { ...dom.model, maxTurns: 20 } },
        "confirmatory",
      ),
    ).toThrow("maxTurns");
    expect(() => validateComparableManifests(base, { ...dom, phase: "safety" }, "confirmatory")).toThrow(
      "phase",
    );
  });
});
