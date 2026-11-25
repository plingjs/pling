import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { resolveAgentConfig, type AgentConfig } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { routes } from "../src/routes";
import { findOrder, resetOrders } from "../src/data/orders";
import App from "../demo/App.vue";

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

describe.skipIf(!enabled)("真模型：跨页身份", () => {
  it(
    "打开详情 → 改状态 → 返回列表",
    async () => {
      resetOrders();
      const router = createRouter({ history: createMemoryHistory(), routes });
      await router.push("/orders");
      await router.isReady();
      const pi = createPling({ onWarn: () => {}, agent: { config }, page: { router } });
      const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router, pi.plugin] } });
      await nextTick();

      await wrapper.find(".dock__launcher").trigger("click");
      await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue(
        "打开 SO-1002 的详情，把状态改为已发货，然后返回订单列表。",
      );
      await wrapper.find(".dock__chat form").trigger("submit");
      await waitForFinal(wrapper);
      await nextTick();

      expect(findOrder("SO-1002")?.status).toBe("shipped");
      expect(router.currentRoute.value.name).toBe("orders");
      expect(pi.registry.snapshot().page).toMatchObject({ path: "/orders" });
    },
    120_000,
  );
});
