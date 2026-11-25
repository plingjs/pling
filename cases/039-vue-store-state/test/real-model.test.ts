import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { resolveAgentConfig, type AgentConfig } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";

/**
 * 真模型跑**这个演示页面本身** —— **默认跳过**。跑法（会真的花 token）：
 *
 *   PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-039-vue-store-state test real-model
 *
 * 走的是开发者那条路：页面里只有一个 `<AgentDock />`，模型来自配置。
 * 脚本模型（dock-flow.test.ts）证明「接线是通的」，这一条证明「真模型 + 这份清单 + 这个提示」
 * 能真的把页面改对。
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

const enabled = envFlag("PLING_REAL_MODEL") && Boolean(config.apiKey);

/**
 * jsdom 的 `AbortController` 和 Node 的 `fetch` 不是同一个 realm 的类 ——
 * 传进去会报「Expected signal to be an instance of AbortSignal」。
 * 这是测试环境的坑（浏览器里两边都来自 window），所以这里把 signal 摘掉。
 */
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(input, init ? { ...init, signal: undefined } : init)) as typeof fetch;

const texts = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll("li.item").map((row) => row.find(".item__text").text());

async function waitFor(read: () => boolean, timeoutMs = 60_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** 等这一轮跑完（面板上出现最终回答）；超时就把对话原样打出来，好判断是模型没动还是流程卡了 */
async function waitForFinal(wrapper: ReturnType<typeof mount>, timeoutMs = 60_000): Promise<void> {
  try {
    await waitFor(() => wrapper.find(".dock__chat .line.final").exists(), timeoutMs);
  } catch (error) {
    console.log("对话（超时现场）：", wrapper.find(".dock__chat").text());
    throw error;
  }
}

async function ask(text: string): Promise<ReturnType<typeof mount>> {
  localStorage.clear();
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { config } });
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [createPinia(), pi.plugin] } });

  await wrapper.find(".dock__launcher").trigger("click");
  await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue(text);
  await wrapper.find(".dock__chat form").trigger("submit");
  return wrapper;
}

describe.skipIf(!enabled)("真模型：只有一个标签的页面", () => {
  it(
    "「标记完成 + 新增一条」：一句话，多步，列表真的变了",
    async () => {
      const wrapper = await ask("把「给猫买猫粮」标记为完成，然后新增一条「周五团建」");
      await waitForFinal(wrapper);
      await nextTick();

      console.log("列表：", texts(wrapper).join(" | "));
      console.log("对话：", wrapper.find(".dock__chat").text().slice(-200));

      expect(wrapper.findAll("li.item").find((row) => row.text().includes("给猫买猫粮"))!.classes()).toContain("is-done");
      expect(texts(wrapper)[0]).toBe("周五团建");
    },
    180_000,
  );

  it(
    "「把已完成的待办都清掉」：自己找到 danger 动作，停下来等批准，批了才执行",
    async () => {
      const wrapper = await ask("把已完成的待办都清掉");
      // `clear_completed` 是 danger → 默认就要问。这里真的点一下「批准本次」，
      // 顺带把「危险动作必须过人工」这条也走一遍。
      await waitFor(() => wrapper.find(".confirm").exists());
      const approve = wrapper.findAll(".confirm button").find((button) => button.text().includes("批准本次"))!;
      await approve.trigger("click");
      await waitForFinal(wrapper);
      await nextTick();

      // 断言底部的计数而不是列表行：模型完全可能顺手切了筛选（它就留在那儿了）——
      // 列表 DOM 因此可能只有几行甚至 0 行，但「一共剩几条」是不受筛选影响的。
      const stats = wrapper.find(".footer__stats").text();
      console.log("计数：", stats);
      console.log("对话：", wrapper.find(".dock__chat").text().slice(-260));

      expect(stats).toBe("共 4 条 · 未完成 4 · 已完成 0");
    },
    180_000,
  );
});
