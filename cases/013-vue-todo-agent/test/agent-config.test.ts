import { describe, expect, it } from "vitest";
import {
  DEFAULT_LIMITS,
  agentConfig,
  checkLimits,
  compactAt,
  describeAgentConfig,
  describeLimits,
  readLimits,
  type AgentConfig,
  type AgentLimits,
} from "../agent.config";

const config = (overrides: Partial<AgentConfig> = {}): AgentConfig => ({
  baseUrl: "https://api.example.com/v1",
  model: "some-model",
  apiKey: "sk-test",
  temperature: 0.3,
  maxTokens: 512,
  systemPrompt: "你好",
  stream: true,
  limits: { ...DEFAULT_LIMITS },
  ...overrides,
});

const limits = (overrides: Partial<AgentLimits> = {}): AgentLimits => ({ ...DEFAULT_LIMITS, ...overrides });

describe("agent.config.ts：配置就是一个普通对象", () => {
  it("没给 .env.local 也能跑：有一份能看的默认值", () => {
    expect(agentConfig.baseUrl).toBeTruthy();
    expect(agentConfig.model).toBeTruthy();
    expect(typeof agentConfig.temperature).toBe("number");
    expect(agentConfig.maxTokens).toBeGreaterThan(0);
    expect(agentConfig.limits).toEqual(DEFAULT_LIMITS);
  });

  it("缺什么就说缺什么，并且告诉你去哪儿补（不静默失败）", () => {
    expect(describeAgentConfig(config({ baseUrl: "" }))).toMatchObject({ ready: false });
    expect(describeAgentConfig(config({ baseUrl: "" })).hint).toContain("VITE_AGENT_BASE_URL");
    expect(describeAgentConfig(config({ model: "" })).hint).toContain("VITE_AGENT_MODEL");
    expect(describeAgentConfig(config({ apiKey: "" })).hint).toContain("VITE_AGENT_API_KEY");
    for (const broken of [config({ baseUrl: "" }), config({ model: "" }), config({ apiKey: "" })]) {
      expect(describeAgentConfig(broken).hint).toContain(".env.local");
    }
  });

  it("走相对路径（dev server 代理 / 将来的薄 Node 层）时不需要 apiKey", () => {
    expect(describeAgentConfig(config({ baseUrl: "/llm/v1", apiKey: "" }))).toEqual({ ready: true, hint: "" });
  });

  it("齐了就是 ready", () => {
    expect(describeAgentConfig(config())).toEqual({ ready: true, hint: "" });
  });
});

describe("限额：五个数字都能从环境变量来", () => {
  it("不填就是框架默认值（行为和以前完全一样）", () => {
    expect(readLimits({})).toEqual({ maxTurns: 10, contextTokens: 8192, reserveForOutput: 1024, compactRatio: 0.8, keepRecent: 6 });
  });

  it("填了就按填的来，空格和空串当没填", () => {
    expect(
      readLimits({
        VITE_AGENT_MAX_TURNS: "3",
        VITE_AGENT_CONTEXT_TOKENS: " 4096 ",
        VITE_AGENT_RESERVE_FOR_OUTPUT: "512",
        VITE_AGENT_COMPACT_RATIO: "0.5",
        VITE_AGENT_KEEP_RECENT: "2",
      }),
    ).toEqual({ maxTurns: 3, contextTokens: 4096, reserveForOutput: 512, compactRatio: 0.5, keepRecent: 2 });

    expect(readLimits({ VITE_AGENT_MAX_TURNS: "   " }).maxTurns).toBe(10);
    expect(readLimits({ VITE_AGENT_MAX_TURNS: "abc" }).maxTurns).toBe(10);
  });

  it("压缩水位 = (预算 − 预留) × 比例，默认 5734", () => {
    expect(compactAt(DEFAULT_LIMITS)).toBe(5734);
    expect(compactAt(limits({ contextTokens: 4096, reserveForOutput: 512, compactRatio: 0.5 }))).toBe(1792);
  });

  it("生效值能说成一句话，给面板挂着", () => {
    expect(describeLimits(DEFAULT_LIMITS)).toBe("上下文 8192 · 预留输出 1024 · 约 5734 起压缩 · 压缩后留 6 条 · 每次最多 10 轮");
  });
});

describe("限额填错了要当场说，不能让压缩逻辑跑成怪样子", () => {
  it("越界 / 非整数 / 预留比预算还大，都能被指出来", () => {
    expect(checkLimits(limits())).toEqual([]);
    expect(checkLimits(limits({ compactRatio: 5 })).join()).toContain("VITE_AGENT_COMPACT_RATIO");
    expect(checkLimits(limits({ compactRatio: 0 })).join()).toContain("VITE_AGENT_COMPACT_RATIO");
    expect(checkLimits(limits({ maxTurns: 0 })).join()).toContain("VITE_AGENT_MAX_TURNS");
    expect(checkLimits(limits({ maxTurns: 1.5 })).join()).toContain("VITE_AGENT_MAX_TURNS");
    expect(checkLimits(limits({ keepRecent: -1 })).join()).toContain("VITE_AGENT_KEEP_RECENT");
    expect(checkLimits(limits({ contextTokens: 2048, reserveForOutput: 2048 })).join()).toContain("至少要留 1024");
  });

  it("限额不对时整份配置算不可用，hint 里点名是哪个变量", () => {
    const readiness = describeAgentConfig(config({ limits: limits({ maxTurns: 0 }) }));
    expect(readiness.ready).toBe(false);
    expect(readiness.hint).toContain("VITE_AGENT_MAX_TURNS");
    expect(readiness.hint).toContain(".env.local");
  });
});
