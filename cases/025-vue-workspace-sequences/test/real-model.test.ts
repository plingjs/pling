import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { resolveAgentConfig, type AgentConfig } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";
import { pacing } from "../demo/pacing";
import { activity } from "../src/data/activity";

/**
 * 真模型（默认跳过，会花 token）：
 *
 *   PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-025-vue-workspace-sequences test real-model
 *
 * 验的是「模型看到 `流程: 2 步` 会不会直接调 move_ticket」，
 * 而不是自己拆成 select_ticket + drop_into_column 两次调用。
 */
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

async function waitFor(read: () => boolean, timeoutMs = 90_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(input, init ? { ...init, signal: undefined } : init)) as typeof fetch;

beforeEach(() => {
  activity.splice(0, activity.length);
  document.body.innerHTML = "";
});

describe.skipIf(!enabled)("真模型：单元素操作序列", () => {
  it(
    "「把导出报表字段缺失移到处理中」→ 1 次 move_ticket、2/2 步",
    async () => {
      pacing.preferRealModel = true;
      pacing.stepDelayMs = 0;
      pacing.minActionIntervalMs = 0;
      localStorage.clear();

      const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { config } });
      const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });
      await nextTick();

      expect(wrapper.find(".console").text()).toContain("move_ticket (flow:2 steps / write)");

      await wrapper.find(".dock__launcher").trigger("click");
      await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue("把「导出报表字段缺失」移到处理中");
      await wrapper.find(".dock__chat form").trigger("submit");
      await waitFor(() => wrapper.find(".dock__chat .line.final").exists());
      await nextTick();

      console.log("对话：", wrapper.find(".dock__chat").text().slice(-300));
      const card = wrapper.find('[data-ticket="T-1002"]');
      expect(card.element.closest("[data-column]")?.getAttribute("data-column")).toBe("doing");

      await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("运行"))!.trigger("click");
      const rows = wrapper.findAll(".dock__activity li");
      expect(rows).toHaveLength(1);
      expect(rows[0]!.text()).toContain("move_ticket");
      expect(rows[0]!.text()).toContain("流程 2/2 步");
    },
    120_000,
  );
});
