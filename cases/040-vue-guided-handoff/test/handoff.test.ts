import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPolicy } from "@plingjs/core";
import { autoApprove, createAgentLoop, createHandoffQueue, createReplayLlm } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";
import { EXPORT_CODE } from "../src/composables/todos";

/**
 * 案例 040：导出前必须由人输入验证码，并且用两步指引带用户完成。
 *
 * 这里验的是**完整的接力路径**：
 *   模型看到 `export_todos` → 流程打开导出面板 → 到了 `export_submit` 停下来
 *   → 人在面板里输入验证码并点「确认导出」→ 人点「我已完成」→ 模型拿到结果继续。
 */
function setup() {
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

async function waitFor<T>(read: () => T | null | undefined, timeoutMs = 10_000): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

const fastSettle = async (): Promise<void> => {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

beforeEach(() => {
  localStorage.clear();
});

describe("动作清单：导出是一个「流程 + 人工步骤」", () => {
  it("工具栏只有流程入口；验证码按钮在面板打开后才出现，并带 handoff 声明", async () => {
    const { pi, wrapper } = setup();
    const ids = () => pi.registry.snapshot().actions.map((action) => action.id);

    expect(ids()).toContain("export_todos");
    expect(ids()).toContain("open_export");
    expect(ids()).not.toContain("export_submit");

    await pi.registry.get("open_export")!.run!({});
    await nextTick();

    expect(wrapper.find(".export").exists()).toBe(true);
    expect(ids()).toContain("export_submit");
    expect(pi.registry.get("export_submit")!.handoff?.reason).toContain("验证码");
    // 验证码输入框**不该**成为动作：它是人的输入，不是 agent 的输入
    expect(ids()).not.toContain("captcha_input");

    wrapper.unmount();
  });
});

describe("端到端：模型发起接力，人完成验证码", () => {
  it("export_todos → 面板请你接管 → 人输入验证码 → 点我已完成 → 模型继续", async () => {
    const { pi, wrapper } = setup();
    const handoffs = createHandoffQueue({ timeoutMs: 5_000 });
    const llm = createReplayLlm([
      { calls: [{ tool: "export_todos" }] },
      { content: "全部待办已经导出。" },
    ]);
    const loop = createAgentLoop({
      registry: pi.registry,
      policy: createPolicy(autoApprove),
      llm,
      handoff: handoffs.channel,
      settle: fastSettle,
    });

    const running = loop.run("导出待办");

    const pending = await waitFor(() => handoffs.current());
    expect(pending.request.id).toBe("export_submit");
    expect(pending.request.reason).toContain("验证码");

    // 流程的第一步已经把面板打开了（不是模型自己拆开点的）
    await waitFor(() => wrapper.find(".export").exists());
    expect(wrapper.find(".export__code").text()).toBe(EXPORT_CODE);
    expect(wrapper.text()).not.toContain("已导出 6 条待办");

    // 人亲自动手：输入验证码 + 点确认
    await wrapper.find(".export__input").setValue(EXPORT_CODE);
    await wrapper.find(".export__submit").trigger("click");
    await nextTick();
    expect(wrapper.text()).toContain("已导出 6 条待办");

    // 人告诉框架「我已完成」→ 接力放行，模型继续
    expect(handoffs.reply(true)).toBe(true);
    const answer = await running;
    await nextTick();

    expect(answer).toBe("全部待办已经导出。");
    expect(wrapper.find(".export").exists()).toBe(false);

    const toolMessage = llm.received.flat().find((message) => message.role === "tool");
    expect(toolMessage?.content).toContain("handoff");
    expect(toolMessage?.content).toContain("导出结果已经生成");

    wrapper.unmount();
  });
});
