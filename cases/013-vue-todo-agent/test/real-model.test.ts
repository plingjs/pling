import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createAgentRuntime, resolveAgentConfig, type AgentConfig, type SessionEvent } from "@pageelf/agent";
import { createPageelf } from "@pageelf/vue";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * 真模型验证 —— **默认跳过**。跑法（会真的花 token）：
 *
 *   PAGEELF_REAL_MODEL=1 pnpm --filter @pageelf/case-013-vue-todo-agent test real-model
 *
 * 为什么值得留一个：脚本模型（replay）能证明「循环是对的」，证明不了
 * 「模型看见这份清单会怎么做」。这一步是拿真模型验证提示词与清单的质量。
 * 手测（dev server 里点「试一句」）看到的是同一个东西，只是这里能断言。
 */
/** 环境变量开关（不引 node 类型：浏览器和 Node 都能跑） */
function envFlag(name: string): boolean {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name] === "1";
}

/**
 * 配置从 Vite 注入的 `import.meta.env` 读（也就是 `.env.local` 里的 `VITE_AGENT_*`）。
 * 测试跑在 Node 里，没有 dev server 可代理 → 换成直连地址（同一份配置，只换 baseUrl）。
 */
const env = import.meta.env as unknown as Record<string, unknown>;
const target = typeof env.VITE_AGENT_PROXY_TARGET === "string" ? env.VITE_AGENT_PROXY_TARGET : "";
const config: AgentConfig = {
  ...resolveAgentConfig({ env }),
  ...(target ? { baseUrl: `${target.replace(/\/$/, "")}/v1` } : {}),
  stream: false,
};

const enabled = envFlag("PAGEELF_REAL_MODEL") && Boolean(config.apiKey);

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
      const agent = createAgentRuntime({
        registry: pageelf.registry,
        config,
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
      const agent = createAgentRuntime({
        registry: pageelf.registry,
        config,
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

      // 断言底部的计数而不是列表行：模型完全可能顺手切了筛选（它就留在那儿了），
      // 列表 DOM 因此可能只有几行甚至 0 行，但「一共剩几条」不受筛选影响。
      // 种子里两条已完成（t2 / t6）→ 清完应该剩 4 条。
      expect(wrapper.find(".footer__stats").text()).toBe("共 4 条 · 未完成 4 · 已完成 0");
    },
    180_000,
  );
});
