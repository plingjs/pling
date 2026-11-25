import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { resolveAgentConfig, type AgentConfig } from "@plingjs/agent";
import { createRegistry } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";

/**
 * 真模型跑**这个演示页面本身** —— **默认跳过**。跑法（会真的花 token）：
 *
 *   PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-023-vue-order-flow test real-model
 *
 * 走的是开发者那条路：页面里只有一个 `<AgentDock />`，模型来自 `.env.local` 的 `VITE_AGENT_*`。
 * 脚本模型（demo-dock.test.ts）证明「接线是通的」；这一条证明**真模型**看到清单里的
 * 「流程: 8 步」时，会直接调 `fill_note`，而不是自己把 8 步拼出来。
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
  // 演示里为了看清每一步会隔 500ms；用例只看结果，不等
  minActionIntervalMs: 0,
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

async function waitFor(read: () => boolean, timeoutMs = 90_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** 等这一轮跑完（面板上出现最终回答）；超时就把对话原样打出来，好判断是模型没动还是流程卡了 */
async function waitForFinal(wrapper: ReturnType<typeof mount>, timeoutMs = 90_000): Promise<void> {
  try {
    await waitFor(() => wrapper.find(".dock__chat .line.final").exists(), timeoutMs);
  } catch (error) {
    console.log("对话（超时现场）：", wrapper.find(".dock__chat").text());
    throw error;
  }
}

describe.skipIf(!enabled)("真模型：复合动作", () => {
  it(
    "「把 SO-1002 的备注改成约吃饭」→ 模型直接调 fill_note（1 次工具调用，不是自己拼 8 步）",
    async () => {
      localStorage.clear();
      // 和 demo/main.ts 同一份接线：42 行都要进快照，否则「改第 41 行」的变更证据看不见
      const pi = createPling({
        ui: { locale: "zh-CN" },
        onWarn: () => {},
        registry: createRegistry({ recordLimits: { maxRecords: 60 } }),
        agent: { config },
      });
      const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });
      await nextTick();

      // 先确认清单本身没问题：模型看到的是「流程: 8 步」，参数是 orderId / note
      expect(wrapper.find(".console").text()).toContain("fill_note (flow:8 steps / write)");

      await wrapper.find(".dock__launcher").trigger("click");
      await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue("把 SO-1002 的备注改成「约吃饭」");
      await wrapper.find(".dock__chat form").trigger("submit");
      await waitForFinal(wrapper);
      await nextTick();

      console.log("对话：", wrapper.find(".dock__chat").text().slice(-300));

      // 业务结果：备注真的写进去了，弹窗没留下，搜索框回到全量
      expect(wrapper.find('tr[data-order="SO-1002"] td.note').text()).toBe("约吃饭");
      expect(wrapper.find(".dialog").exists()).toBe(false);
      expect((wrapper.find('input[placeholder="订单号 / 客户"]').element as HTMLInputElement).value).toBe("");

      // 框架的账：一次业务操作只有一行 —— 模型若自己拼，这里会是 5～8 行
      await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("运行"))!.trigger("click");
      const rows = wrapper.findAll(".dock__activity li");
      expect(rows).toHaveLength(1);
      expect(rows[0]!.text()).toContain("fill_note");
      expect(rows[0]!.text()).toContain("流程 8/8 步");
    },
    120_000,
  );
});
