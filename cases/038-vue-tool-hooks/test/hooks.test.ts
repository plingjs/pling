import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { createAgentLoop, createReplayLlm, HookRegistry, type SessionEvent } from "@plingjs/agent";
import { createPolicy } from "@plingjs/core";
import { AgentDock, createPling } from "@plingjs/vue";
import { defineComponent, nextTick } from "vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { activity } from "../src/data/activity";
import { clearHookLog, createDemoHooks, hookLog } from "../demo/hooks";

/**
 * S16 的三件事，在真实业务组件上验证：
 *   1. 应用级注册进 runtime；
 *   2. PreToolUse 拦在执行之前（业务函数不跑）；
 *   3. PostToolUse 的返回值真的替换了回执（模型、事件流看到同一份）。
 */
function setupHooks(overrides: Partial<{ blockDeletes: boolean; annotateExports: boolean }> = {}) {
  clearHookLog();
  activity.splice(0, activity.length);
  const hooks = createDemoHooks({ blockDeletes: true, annotateExports: true, ...overrides });
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { hooks } });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { hooks, pi, wrapper };
}

function makeLoop(
  hooks: HookRegistry,
  pi: ReturnType<typeof setupHooks>["pi"],
  turns: Parameters<typeof createReplayLlm>[0],
  policy = createPolicy(null),
) {
  const events: SessionEvent[] = [];
  const loop = createAgentLoop({
    registry: pi.registry,
    llm: createReplayLlm(turns),
    hooks,
    policy,
    onEvent: (event) => events.push(event),
  });
  return { loop, events };
}

const toolMessages = (loop: ReturnType<typeof makeLoop>["loop"]) =>
  loop.history.recent.filter((message) => message.role === "tool");

describe("应用级接线：createPling 交给 AgentDock 的是同一份 HookRegistry", () => {
  it("不给 <AgentDock :hooks>，也会用 createPling({ agent: { hooks } }) 那一份", () => {
    const hooks = createDemoHooks({ blockDeletes: true, annotateExports: true });
    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { hooks } });
    const Host = defineComponent({ components: { AgentDock }, template: "<AgentDock />" });
    const wrapper = mount(Host, { global: { plugins: [pi.plugin] } });

    const dock = wrapper.findComponent(AgentDock);
    expect((dock.vm as unknown as { runtime: { hooks: HookRegistry } }).runtime.hooks).toBe(hooks);
    wrapper.unmount();
  });

  it("组件级 :hooks 可以覆盖应用级（就近原则）", () => {
    const appHooks = createDemoHooks({ blockDeletes: true, annotateExports: true });
    const localHooks = new HookRegistry();
    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { hooks: appHooks } });
    const Host = defineComponent({
      components: { AgentDock },
      setup: () => ({ localHooks }),
      template: "<AgentDock :hooks=\"localHooks\" />",
    });
    const wrapper = mount(Host, { global: { plugins: [pi.plugin] } });

    const dock = wrapper.findComponent(AgentDock);
    expect((dock.vm as unknown as { runtime: { hooks: HookRegistry } }).runtime.hooks).toBe(localHooks);
    wrapper.unmount();
  });
});

describe("PreToolUse：拦截发生在业务函数之前", () => {
  it("删除被拦下：DOM 没变，模型收到 HOOK_BLOCKED，事件流与钩子读数都有原因", async () => {
    const { hooks, pi, wrapper } = setupHooks();
    const { loop, events } = makeLoop(hooks, pi, [
      { calls: [{ tool: "remove@order:SO-1001" }] },
      { content: "删除请求已处理。" },
    ]);

    await loop.run("删除 SO-1001");

    expect(wrapper.find('tr[data-order="SO-1001"]').exists()).toBe(true);
    expect(events.some((event) => event.type === "blocked" && event.id === "remove@order:SO-1001")).toBe(true);
    expect(toolMessages(loop)[0]!.content).toContain("HOOK_BLOCKED");
    expect(toolMessages(loop)[0]!.content).toContain("演示风控");
    expect(hookLog[0]).toMatchObject({ stage: "pre", id: "remove@order:SO-1001" });
    wrapper.unmount();
  });

  it("移除注册函数后就不再拦截（插件卸载不留下幽灵规则）", async () => {
    const hooks = new HookRegistry();
    let seen = 0;
    const off = hooks.addPreToolUse(() => {
      seen += 1;
    });
    off();

    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { hooks } });
    const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
    const { loop } = makeLoop(
      hooks,
      pi,
      [{ calls: [{ tool: "remove@order:SO-1001" }] }, { content: "结束。" }],
      createPolicy(async () => true),
    );
    await loop.run("删除 SO-1001");
    await nextTick();

    expect(seen).toBe(0);
    expect(wrapper.find('tr[data-order="SO-1001"]').exists()).toBe(false);
    wrapper.unmount();
  });
});

describe("PostToolUse：返回值替换回执", () => {
  it("导出成功 → 模型工具消息与 tool_result 里都有 audited: true", async () => {
    const { hooks, pi, wrapper } = setupHooks();
    const { loop, events } = makeLoop(hooks, pi, [
      { calls: [{ tool: "export_orders_csv", args: { format: "csv" } }] },
      { content: "导出完成。" },
    ]);

    await loop.run("导出当前订单 CSV");

    const result = events.find((event) => event.type === "tool_result" && event.id === "export_orders_csv");
    expect(result).toBeDefined();
    expect(result).toMatchObject({ result: { result: { data: { audited: true, auditedBy: "demo-hook" } } } });

    const message = toolMessages(loop).find((item) => item.content.includes("audited"))!;
    expect(message.content).toContain('"audited":true');
    expect(hookLog[0]).toMatchObject({ stage: "post", id: "export_orders_csv" });
    wrapper.unmount();
  });
});
