import { readFileSync } from "node:fs";
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import type { SessionEvent } from "@pageelf/agent";
import { createPageelf } from "@pageelf/vue";
import { agentConfig, type AgentConfig } from "../agent.config";
import TodoApp from "../src/components/TodoApp.vue";
import { createPageAgent } from "../src/agent/session";

/**
 * 真模型验证 —— **默认跳过**。跑法（会真的花 token）：
 *
 *   PAGEELF_REAL_MODEL=1 pnpm --filter @pageelf/case-013-vue-todo-agent test real-model
 *
 * 为什么值得留一个：脚本模型（replay）能证明「循环是对的」，证明不了
 * 「模型看见这份清单会怎么做」。这一步是拿真模型验证提示词与清单的质量。
 * 手测（dev server 里点「试一句」）看到的是同一个东西，只是这里能断言。
 */
/**
 * 直接读 `.env.local`，**不 import vite**：
 * 在 jsdom 环境里加载 vite 的入口会踩 esbuild 的 `TextEncoder` 断言（环境被 jsdom 换过）。
 * 这里只要两个值，五行解析就够了。
 */
function readDotEnv(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  let raw = "";
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    return out;
  }
  for (const line of raw.split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match) out[match[1]!] = match[2]!.replace(/^["']|["']$/g, "");
  }
  return out;
}

// jsdom 里 import.meta.url 是 http://（不是 file://），所以按 cwd 找（vitest 的 cwd 就是案例目录）
const env = readDotEnv(`${process.cwd()}/.env.local`);
const apiKey = env.VITE_AGENT_API_KEY || agentConfig.apiKey;
const target = env.VITE_AGENT_PROXY_TARGET;
/** 测试跑在 Node 里，没有 dev server 可代理 → 直连；有代理地址就用它拼出直连地址 */
const direct: AgentConfig = {
  ...agentConfig,
  baseUrl: target ? `${target.replace(/\/$/, "")}/v1` : agentConfig.baseUrl,
  stream: false,
};

const enabled = process.env.PAGEELF_REAL_MODEL === "1" && Boolean(direct.baseUrl) && Boolean(apiKey);

/**
 * jsdom 的 `AbortController` 和 Node 的 `fetch` 不是同一个 realm 的类 ——
 * 传进去会报「Expected signal to be an instance of AbortSignal」。
 * 这是测试环境的坑，不是产品问题（浏览器里两边都来自 window）。
 * 所以这里把 signal 摘掉：这个用例验的是「真模型 + 真页面」，取消链路另有专门的用例。
 */
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(input, init ? { ...init, signal: undefined } : init)) as typeof fetch;

const texts = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll("li.item").map((row) => row.find(".item__text").text());

describe.skipIf(!enabled)("真模型：一句话 → 连续多步 → 列表真的变了", () => {
  it(
    "「标记完成 + 新增一条」",
    async () => {
      localStorage.clear();
      const pageelf = createPageelf(undefined, { onWarn: () => {} });
      const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

      const events: SessionEvent[] = [];
      const agent = createPageAgent({
        registry: pageelf.registry,
        config: { ...direct, apiKey },
        gate: () => false,
        onEvent: (event) => events.push(event),
      });

      const answer = await agent.session.send("把「给猫买猫粮」标记为完成，然后新增一条「周五团建」");
      await nextTick();

      for (const event of events) {
        if (event.type === "tool_call") console.log(`  → ${event.id} ${JSON.stringify(event.args)}`);
        if (event.type === "tool_result") console.log(`    ${JSON.stringify(event.result)}`);
        if (event.type === "error") console.log(`  !! ${event.code} ${event.message}`);
      }
      console.log("回答：", answer);
      console.log("列表：", texts(wrapper).join(" | "));

      const row = wrapper.findAll("li.item").find((item) => item.text().includes("给猫买猫粮"))!;
      expect(row.classes()).toContain("is-done");
      expect(texts(wrapper)).toContain("周五团建");
      expect(agent.telemetry.summary().toolCalls).toBeGreaterThanOrEqual(2);
    },
    180_000,
  );

  it(
    "「把已完成的待办都清掉」：自己找到 danger 动作并执行",
    async () => {
      localStorage.clear();
      const pageelf = createPageelf(undefined, { onWarn: () => {} });
      const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

      const events: SessionEvent[] = [];
      const agent = createPageAgent({
        registry: pageelf.registry,
        config: { ...direct, apiKey },
        gate: () => false,
        onEvent: (event) => events.push(event),
      });

      const answer = await agent.session.send("把已完成的待办都清掉");
      await nextTick();

      for (const event of events) {
        if (event.type === "tool_call") console.log(`  → ${event.id} ${JSON.stringify(event.args)}`);
      }
      console.log("回答：", answer);
      console.log("列表：", texts(wrapper).join(" | "));

      // 种子里两条已完成（t2 / t6）
      expect(texts(wrapper)).toHaveLength(4);
      expect(texts(wrapper)).not.toContain("把周报发给团队");
    },
    180_000,
  );
});
