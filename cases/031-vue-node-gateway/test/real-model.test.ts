import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { createOpenAiLlm } from "@plingjs/agent";
import { createPlingGateway } from "@plingjs/server";
import { createPling } from "@plingjs/vue";
import { createDemoAuth } from "../src/demo-auth.mjs";
import { createMemoryHistory, createRouter } from "vue-router";
import { routes } from "../src/routes";
import { findOrder, resetOrders } from "../src/data/orders";
import App from "../demo/App.vue";

const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
const env = proc?.env ?? {};
const baseUrl = env.PLING_UPSTREAM_BASE_URL?.trim() ?? "";
const apiKey = env.PLING_UPSTREAM_API_KEY?.trim() ?? "";
const model = env.PLING_MODEL?.trim() || "deepseek-chat";
const enabled = env.PLING_REAL_MODEL === "1" && Boolean(baseUrl && apiKey);

async function waitForFinal(wrapper: ReturnType<typeof mount>, timeoutMs = 90_000): Promise<void> {
  const startedAt = Date.now();
  while (!wrapper.find(".dock__chat .line.final").exists()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error(`等待超时：${wrapper.find(".dock__chat").text()}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe.skipIf(!enabled)("真模型：经 @plingjs/server 网关完成跨页任务", () => {
  it(
    "打开详情 → 改状态 → 返回列表",
    async () => {
      const auth = createDemoAuth({
        username: "real-model-test",
        password: "test-only-password-long-enough",
        publicOrigin: "http://localhost:5191",
      });
      const session = auth.login("real-model-test", "test-only-password-long-enough");
      if (!session.ok) throw new Error("real-model test session setup failed");
      const sessionCookie = session.cookie.split(";", 1)[0]!;
      const gateway = createPlingGateway({
        upstream: { baseUrl, apiKey },
        model,
        authorize: auth.authorize,
        timeoutMs: 60_000,
      });
      // jsdom 的 AbortSignal 不是 Node 的实例，交给 undici 的 Request 会抛错。
      // 这里只剥掉 signal（测试环境无需超时中断），真实浏览器的 fetch 不经这条路径。
      const gatewayFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        headers.set("origin", auth.origin);
        headers.set("cookie", sessionCookie);
        return gateway.handle(new Request(input, init ? { ...init, headers, signal: undefined } : { headers }));
      }) as typeof fetch;
      const llm = createOpenAiLlm({
        baseUrl: "http://gateway.local/v1",
        model,
        apiKey: "",
        fetch: gatewayFetch,
        stream: false,
      });

      resetOrders();
      const router = createRouter({ history: createMemoryHistory(), routes });
      await router.push("/orders");
      await router.isReady();
      const pi = createPling({ onWarn: () => {}, agent: { llm } });
      const originalFetch = globalThis.fetch;
      globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === "/api/auth/session") {
          return Promise.resolve(new Response(JSON.stringify({ authenticated: true }), {
            headers: { "content-type": "application/json" },
          }));
        }
        return originalFetch(input, init);
      }) as typeof fetch;
      const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router, pi.plugin] } });
      try {
        await new Promise((resolve) => setTimeout(resolve, 0));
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
      } finally {
        wrapper.unmount();
        globalThis.fetch = originalFetch;
      }
    },
    120_000,
  );
});
