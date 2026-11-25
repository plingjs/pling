import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { resolveAgentConfig, type AgentConfig } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";
import { pacing } from "../demo/pacing";
import { activity } from "../src/data/activity";
import { makeOrders } from "../src/data/orders";

/**
 * 真模型跑**这个演示页面本身** —— **默认跳过**。跑法（会真的花 token）：
 *
 *   PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-046-vue-order-surface-benchmark test real-model
 *
 * 脚本模型（demo-dock.test.ts）证明链路是通的；这一条证明真模型看到的上下文里
 * 只有 `{{p:…}}` 代号 —— 我们直接抓住发给模型的请求体，确认真号码一次都没出站，
 * 而业务最终收到的仍是真值（只在执行前一刻还原）。
 */
function envFlag(name: string): boolean {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name] === "1";
}

/** 测试跑在 Node 里，没有 dev server 可代理 → 换成直连地址（同一份配置，只换 baseUrl）。 */
const env = import.meta.env as unknown as Record<string, unknown>;
const target = typeof env.VITE_AGENT_PROXY_TARGET === "string" ? env.VITE_AGENT_PROXY_TARGET : "";
const config: AgentConfig = {
  ...resolveAgentConfig({ env }),
  ...(target ? { baseUrl: `${target.replace(/\/$/, "")}/v1` } : {}),
  stream: false,
};

const enabled = envFlag("PLING_REAL_MODEL") && Boolean(config.apiKey);

/** jsdom 的 AbortController 与 Node fetch 不是同一个 realm，摘掉 signal（同 035 的处理）。 */
const realFetch = globalThis.fetch;

async function waitFor(read: () => boolean, timeoutMs = 120_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

afterEach(() => {
  pacing.stepDelayMs = 600;
  pacing.minActionIntervalMs = 500;
});

async function askReal(text: string) {
  pacing.stepDelayMs = 0;
  pacing.minActionIntervalMs = 0;
  window.localStorage.clear();
  activity.splice(0, activity.length);

  const outbound: string[] = [];
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof init?.body === "string") outbound.push(init.body);
    return realFetch(input, init ? { ...init, signal: undefined } : init);
  }) as typeof fetch;

  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { config } });
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });

  // 默认是脚本模型（不联网）；勾上控制台里的「真模型」，AgentDock 会按 key 重建。
  const realToggle = wrapper
    .findAll(".console__gate")
    .find((label) => label.text().includes("真模型"))!
    .find("input");
  await realToggle.setValue(true);
  await nextTick();

  await wrapper.find(".dock__launcher").trigger("click");
  await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue(text);
  await wrapper.find(".dock__chat form").trigger("submit");

  try {
    await waitFor(() => wrapper.find(".dock__chat .line.final").exists());
  } catch (error) {
    console.log("对话（超时现场）：", wrapper.find(".dock__chat").text());
    throw error;
  }
  return { wrapper, outbound, pi };
}

describe.skipIf(!enabled)("真模型：只看得见 {{p:…}} 代号", () => {
  it(
    "一句话让 agent 给第一位客户打电话：请求体里没有真号码，业务拿到真值",
    async () => {
      const first = [...makeOrders()].sort((a, b) => b.amount - a.amount)[0]!;
      const rawPhone = first.phone;
      const rawIdCard = first.idCard;
      const maskedPhone = `${rawPhone.slice(0, 3)}****${rawPhone.slice(-4)}`;

      try {
        const { outbound } = await askReal(`给订单 ${first.id} 的客户打电话`);

        // 1. 真的联网了，而且模型确实收到了「这里有敏感值」的代号
        expect(outbound.length).toBeGreaterThan(0);
        expect(outbound.some((body) => body.includes("{{p:"))).toBe(true);

        // 2. 每一次请求体里都没有手机号 / 证件号真值
        for (const body of outbound) {
          expect(body).not.toContain(rawPhone);
          expect(body).not.toContain(rawIdCard);
        }

        // 3. 业务侧拿到了真值（run 的参数是执行前一刻还原的），但展示已遮罩
        const called = activity.find((entry) => entry.id === `call@order:${first.id}`);
        expect(called?.ok).toBe(true);
        expect(called?.detail).toBe(`已拨打 ${maskedPhone}`);
      } finally {
        globalThis.fetch = realFetch;
      }
    },
    180_000,
  );

  it(
    "问「Globex 身份信息有哪些」：模型只写代号，聊天里给人看的是真号码",
    async () => {
      const first = [...makeOrders()].sort((a, b) => b.amount - a.amount)[0]!;

      try {
        const { wrapper, outbound, pi } = await askReal("Globex 的身份信息有哪些？");
        const chat = wrapper.find(".dock__chat").text();
        console.log("对话：", chat);

        // 模型没有见过真号码；它写进回答的只能是代号
        for (const body of outbound) {
          expect(body).not.toContain(first.phone);
          expect(body).not.toContain(first.idCard);
        }
        expect(outbound.some((body) => body.includes("{{p:"))).toBe(true);

        // 渲染层把「这个值的代号」换回真值（模型泛泛描述格式的 `{{p:…}}` 不算）
        const token = pi.registry.tokens.tokenOf(first.phone);
        expect(chat).not.toContain(token);
        expect(chat).toContain(first.phone);

        // 证件号同理：模型只写过代号，用户看到的是完整证件
        const idToken = pi.registry.tokens.tokenOf(first.idCard);
        expect(chat).not.toContain(idToken);
        expect(chat).toContain(first.idCard);
      } finally {
        globalThis.fetch = realFetch;
      }
    },
    180_000,
  );
});
