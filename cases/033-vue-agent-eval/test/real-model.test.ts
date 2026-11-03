import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPolicy } from "@plingjs/core";
import { createAgentLoop, createOpenAiLlm, formatReport, resolveAgentConfig, runEvaluation, type AgentConfig, type SessionEvent } from "@plingjs/agent";
import { resetOrders } from "../src/data/orders";
import { createSuiteCases } from "../src/eval/suite";
import { setup } from "./helpers";

function envFlag(name: string): boolean {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name] === "1";
}

const env = import.meta.env as unknown as Record<string, unknown>;
const target = typeof env.VITE_AGENT_PROXY_TARGET === "string" ? env.VITE_AGENT_PROXY_TARGET : "";
const config: AgentConfig = {
  ...resolveAgentConfig({ env }),
  ...(target ? { baseUrl: `${target.replace(/\/$/, "")}/v1` } : {}),
  stream: false,
  minActionIntervalMs: 0,
};
const enabled = envFlag("PLING_REAL_MODEL") && Boolean(config.apiKey);

// jsdom 的 AbortSignal 不是 Node 的实例，测试里交给适配器前先剥掉。
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(input, init ? { ...init, signal: undefined } : init)) as typeof fetch;

describe.skipIf(!enabled)("真模型：033 评测集", () => {
  it(
    "四条跨页 / 只读任务全部通过过程与业务结果断言",
    async () => {
      const { router, pi, cleanup } = await setup({ initial: "/orders" });
      try {
        const cases = createSuiteCases(router);
        const events: SessionEvent[] = [];
        const loop = createAgentLoop({
          registry: pi.registry,
          policy: createPolicy(async () => true),
          llm: createOpenAiLlm(config),
          onEvent: (event) => events.push(event),
        });

        const report = await runEvaluation({
          run: (input) => loop.run(input),
          hooks: loop.hooks,
          cases,
          events: () => events,
          measure: () => ({ turns: loop.turnsUsed }),
          reset: async () => {
            loop.reset();
            events.length = 0;
            resetOrders();
            await router.push({ name: "orders" });
            await nextTick();
          },
        });

        expect(report.failed, formatReport(report)).toBe(0);
      } finally {
        cleanup();
      }
    },
    300_000,
  );
});
