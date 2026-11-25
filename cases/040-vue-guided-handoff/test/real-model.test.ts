import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { resolveAgentConfig, type AgentConfig } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";
import { EXPORT_CODE } from "../src/composables/todos";

/**
 * 真模型跑**这个演示页面本身** —— **默认跳过**。跑法（会真的花 token）：
 *
 *   PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-040-vue-guided-handoff test real-model
 *
 * 走的是开发者那条路：页面里只有一个 `<AgentDock />`，模型来自配置。
 * 脚本模型（handoff.test.ts）证明接力链路是通的；这一条证明真模型看到
 * 「需人工」标签后，会调用流程并在人工步骤处停下来，而不是猜验证码。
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

async function waitFor(read: () => boolean, timeoutMs = 60_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** 等这一轮跑完（面板上出现最终回答）；超时就把对话原样打出来，好判断是模型没动还是流程卡了 */
async function waitForFinal(wrapper: ReturnType<typeof mount>, timeoutMs = 120_000): Promise<void> {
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
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });

  await wrapper.find(".dock__launcher").trigger("click");
  await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue(text);
  await wrapper.find(".dock__chat form").trigger("submit");
  return wrapper;
}

describe.skipIf(!enabled)("真模型：导出前必须由人输入验证码", () => {
  it(
    "一句话 → 打开导出面板 → agent 停在人工步骤 → 人输验证码 → 点我已完成 → 继续回答",
    async () => {
      const wrapper = await ask("导出待办");

      // agent 必须走到「请你接管」，不能自己猜验证码或重复调用。
      await waitFor(() => wrapper.find(".dock__chat .handoff").exists());
      const handoff = wrapper.find(".dock__chat .handoff");
      console.log("接管条：", handoff.text());
      expect(handoff.text()).toContain("export_submit");
      expect(handoff.text()).toContain("验证码");

      // 人亲自动手：输入面板里显示的验证码，再点确认导出。
      await waitFor(() => wrapper.find(".export__input").exists());
      expect(wrapper.find(".export__code").text()).toBe(EXPORT_CODE);
      await wrapper.find(".export__input").setValue(EXPORT_CODE);
      await wrapper.find(".export__submit").trigger("click");
      await nextTick();
      expect(wrapper.find(".toolbar__exported").exists()).toBe(true);

      // 告诉框架「我已完成」；框架会用 expect 确认导出结果真的生成。
      const done = wrapper.findAll(".dock__chat .handoff button").find((button) => button.text().includes("我已完成"))!;
      await done.trigger("click");
      await waitForFinal(wrapper);
      await nextTick();

      console.log("对话：", wrapper.find(".dock__chat").text().slice(-300));
      expect(wrapper.text()).toContain("已导出 6 条待办");
      expect(wrapper.find(".dock__chat .handoff").exists()).toBe(false);
    },
    180_000,
  );

  it(
    "用户取消接力：不导出，agent 不会假装成功",
    async () => {
      const wrapper = await ask("导出待办");
      await waitFor(() => wrapper.find(".dock__chat .handoff").exists());

      const cancel = wrapper.findAll(".dock__chat .handoff button").find((button) => button.text().includes("取消"))!;
      await cancel.trigger("click");
      await waitForFinal(wrapper);
      await nextTick();

      console.log("对话：", wrapper.find(".dock__chat").text().slice(-300));
      expect(wrapper.find(".toolbar__exported").exists()).toBe(false);
      expect(wrapper.find(".dock__chat .handoff").exists()).toBe(false);
    },
    180_000,
  );
});
