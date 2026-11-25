import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { resolveAgentConfig, type AgentConfig } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";

/** 真模型默认跳过：PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-028-vue-feedback test real-model */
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

const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(input, init ? { ...init, signal: undefined } : init)) as typeof fetch;

async function waitForFinal(wrapper: ReturnType<typeof mount>, timeoutMs = 90_000): Promise<void> {
  const startedAt = Date.now();
  while (!wrapper.find(".dock__chat .line.final").exists()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error(`等待超时：${wrapper.find(".dock__chat").text()}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe.skipIf(!enabled)("真模型：校验反馈闭环", () => {
  it(
    "空提交 → 读到 feedback → 按字段补全 → 创建成功",
    async () => {
      const pi = createPling({ onWarn: () => {}, agent: { config } });
      const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });
      await nextTick();

      await wrapper.find(".dock__launcher").trigger("click");
      await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue(
        "先不填任何字段，直接提交一次；看到页面反馈后，按反馈补全客户「华远科技」、金额 3200、回款日 30 天后，然后再次提交。",
      );
      await wrapper.find(".dock__chat form").trigger("submit");
      await waitForFinal(wrapper);
      await nextTick();

      expect(pi.registry.snapshot().recordsTotal).toBeGreaterThanOrEqual(1);
      expect(wrapper.findAll("tbody tr").length).toBeGreaterThanOrEqual(1);
    },
    120_000,
  );
});
