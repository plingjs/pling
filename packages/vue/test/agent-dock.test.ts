import { mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";
import { createReplayLlm, type SessionEvent } from "@pageelf/agent";
import { createPageelf } from "../src/directive";
import AgentDock from "../src/components/AgentDock.vue";

/**
 * `<AgentDock />`：一个标签接完。
 *
 * 这里验的就是「开发者什么都没接」那条路：注册表从 `usePageelf()` 拿、
 * 模型从应用级 setup 拿、会话/事件流/闸门/水位全在组件里。
 */

const config = { baseUrl: "/llm/v1", model: "test-model" } as const;

/** 宿组件：一个原生按钮 + 一个悬浮入口（真实项目里就是这个形状） */
function host(options: { onRun?: () => void; danger?: boolean } = {}) {
  return defineComponent({
    template: `
      <div>
        <button
          id="save"
          :v-tool="null"
          v-tool="{ id: 'save', desc: '保存一下', ${options.danger ? "kind: 'danger'," : ""} run: onRun }"
          @click="onRun && onRun()"
        >保存</button>
        <AgentDock />
      </div>
    `,
    components: { AgentDock },
    setup: () => ({ onRun: options.onRun }),
  });
}

function setup(options: { turns?: unknown[]; agent?: Record<string, unknown>; host?: { onRun?: () => void; danger?: boolean } } = {}) {
  const pageelf = createPageelf({
    onWarn: () => {},
    agent: {
      config,
      // 这些用例只关心「接线有没有接上」，不关心确认：把闸门关掉省掉一路点击。
      // 默认行为（写动作会停下来问）有专门的用例，别在这里测。
      gate: () => false,
      llm: createReplayLlm((options.turns ?? [{ content: "好" }]) as never),
      ...(options.agent ?? {}),
    },
  });
  const wrapper = mount(host(options.host), { attachTo: document.body, global: { plugins: [pageelf.plugin] } });
  return { pageelf, wrapper };
}

/** 不同宿组件挂出来的 wrapper 泛型不一样；测试里只用 find / findAll，按结构取类型 */
type AnyWrap = Pick<VueWrapper, "find" | "findAll">;

const launcher = (wrapper: AnyWrap) => wrapper.find(".dock__launcher");
const input = (wrapper: AnyWrap) => wrapper.find(".dock__chat .composer input");

async function say(wrapper: AnyWrap, text: string): Promise<void> {
  await input(wrapper).setValue(text);
  await wrapper.find(".dock__chat form").trigger("submit");
  await nextTick();
}

async function waitFor(read: () => boolean, timeoutMs = 2_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("<AgentDock>：悬浮入口 + 自动接线", () => {
  it("默认只是个悬浮按钮；点开才有面板", async () => {
    const { wrapper } = setup();
    expect(launcher(wrapper).text()).toContain("问助手");
    expect(wrapper.find(".dock__panel").exists()).toBe(false);

    await launcher(wrapper).trigger("click");
    expect(wrapper.find(".dock__panel").exists()).toBe(true);
    expect(wrapper.find(".dock__chat").text()).toContain("页面助手");

    await wrapper.find(".dock__ghost:last-child").trigger("click");
    expect(wrapper.find(".dock__panel").exists()).toBe(false);
  });

  it("一句话 → 模型调用页面动作 → 业务真的变了（开发者一行接线都没写）", async () => {
    const onRun = vi.fn();
    const { wrapper } = setup({
      host: { onRun },
      turns: [{ calls: [{ tool: "save" }] }, { content: "已经保存好了。" }],
    });

    await launcher(wrapper).trigger("click");
    await say(wrapper, "帮我保存");
    // 等跑完（多轮循环是异步的：调用 → 回填 → 再问一次模型）
    await waitFor(() => wrapper.find(".dock__chat").text().includes("已经保存好了。"));

    expect(onRun).toHaveBeenCalledOnce();
    expect(wrapper.find(".dock__chat").text()).toContain("save");
  });

  it("推荐指令（quick）：点一下等于把那句话发出去", async () => {
    const onRun = vi.fn();
    const pageelf = createPageelf({
      onWarn: () => {},
      agent: {
        config,
        gate: () => false, // 这条只测 quick，不测确认
        llm: createReplayLlm([{ calls: [{ tool: "save" }] }, { content: "好了" }] as never),
      },
    });
    const Host = defineComponent({
      template: `<div><button v-tool="{ id: 'save', desc: '保存', run: onRun }">保存</button><AgentDock :quick="['帮我保存']" /></div>`,
      components: { AgentDock },
      setup: () => ({ onRun }),
    });
    const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

    await launcher(wrapper).trigger("click");
    await wrapper.find(".dock__quick button").trigger("click");
    await waitFor(() => onRun.mock.calls.length > 0);
    expect(onRun).toHaveBeenCalledOnce();
  });

  it("没配置模型时不静默失败：把「缺什么、怎么补」当成一条回复贴出来", async () => {
    const pageelf = createPageelf({ onWarn: () => {}, agent: { config: { baseUrl: "", model: "" } } });
    const Host = defineComponent({
      template: `<div><button v-tool="{ id: 'save', desc: '保存' }">保存</button><AgentDock /></div>`,
      components: { AgentDock },
    });
    const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

    await launcher(wrapper).trigger("click");
    expect(wrapper.find(".dock__model").text()).toBe("未配置模型");

    await say(wrapper, "帮我保存");
    expect(wrapper.find(".dock__warn").text()).toContain("VITE_AGENT_BASE_URL");
    expect(wrapper.find(".dock__chat").text()).toContain("VITE_AGENT_BASE_URL");
  });

  it("闸门开着：危险动作停下来等你点「批准本次」，批了才执行", async () => {
    const onRun = vi.fn();
    const pageelf = createPageelf({
      onWarn: () => {},
      agent: {
        config,
        gate: () => true, // 应用级开启闸门
        llm: createReplayLlm([{ calls: [{ tool: "save" }] }, { content: "删了" }] as never),
      },
    });
    const Host = defineComponent({
      template: `<div><button v-tool="{ id: 'save', kind: 'danger', desc: '删除', run: onRun }">删</button><AgentDock /></div>`,
      components: { AgentDock },
      setup: () => ({ onRun }),
    });
    const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

    await launcher(wrapper).trigger("click");
    await say(wrapper, "删掉它");
    await waitFor(() => wrapper.find(".confirm").exists());

    expect(onRun).not.toHaveBeenCalled(); // 没批准之前什么都没做
    expect(wrapper.find(".confirm").text()).toContain("危险操作");

    const approve = wrapper.findAll(".confirm button").find((button) => button.text().includes("批准本次"))!;
    await approve.trigger("click");
    await waitFor(() => onRun.mock.calls.length > 0);
    expect(onRun).toHaveBeenCalledOnce();
  });

  it("声明了要问的动作：停下来等「批准本次」，面板上没有确认开关", async () => {
    const onRun = vi.fn();
    const pageelf = createPageelf({
      onWarn: () => {},
      agent: { config, llm: createReplayLlm([{ calls: [{ tool: "save" }] }, { content: "好了" }] as never) },
    });
    const Host = defineComponent({
      // confirm: true = 「这个写操作我要确认」（默认不问）
      template: `<div><button v-tool="{ id: 'save', desc: '保存', confirm: true, run: onRun }">保存</button><AgentDock /></div>`,
      components: { AgentDock },
      setup: () => ({ onRun }),
    });
    const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

    await launcher(wrapper).trigger("click");
    await say(wrapper, "保存一下");
    await waitFor(() => wrapper.find(".confirm").exists());

    expect(onRun).not.toHaveBeenCalled(); // 没批之前什么都没做
    // 「要不要问」是动作声明的事，不需要用户自己去开一个开关
    expect(wrapper.find(".dock__gate input").exists()).toBe(false);

    const approve = wrapper.findAll(".confirm button").find((button) => button.text().includes("批准本次"))!;
    await approve.trigger("click");
    await waitFor(() => onRun.mock.calls.length > 0);
    expect(onRun).toHaveBeenCalledOnce();
  });

  it("应用级关掉确认通道：直接执行，并在面板上如实标出来", async () => {
    const onRun = vi.fn();
    const pageelf = createPageelf({
      onWarn: () => {},
      agent: {
        config,
        gate: () => false,
        llm: createReplayLlm([{ calls: [{ tool: "save" }] }, { content: "好了" }] as never),
      },
    });
    const Host = defineComponent({
      template: `<div><button v-tool="{ id: 'save', desc: '保存', run: onRun }">保存</button><AgentDock /></div>`,
      components: { AgentDock },
      setup: () => ({ onRun }),
    });
    const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

    await launcher(wrapper).trigger("click");
    expect(wrapper.find(".dock__gate").text()).toBe("确认已关");
    await say(wrapper, "保存一下");
    await waitFor(() => onRun.mock.calls.length > 0);

    expect(onRun).toHaveBeenCalledOnce();
    expect(wrapper.find(".confirm").exists()).toBe(false);
  });

  it("会话事件可以外接（业务要审计 / 自己记日志时不用改组件）", async () => {
    const events: SessionEvent[] = [];
    const pageelf = createPageelf({
      onWarn: () => {},
      agent: {
        config,
        gate: () => false, // 这条只测事件外接，不测确认
        llm: createReplayLlm([{ calls: [{ tool: "save" }] }, { content: "好了" }] as never),
      },
    });
    const Host = defineComponent({
      template: `<div><button v-tool="{ id: 'save', desc: '保存' }">保存</button><AgentDock @event="push" /></div>`,
      components: { AgentDock },
      setup: () => ({ push: (event: SessionEvent) => events.push(event) }),
    });
    const wrapper = mount(Host, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

    await launcher(wrapper).trigger("click");
    await say(wrapper, "保存一下");
    await waitFor(() => events.some((event) => event.type === "final"));

    expect(events.filter((event) => event.type === "tool_result").map((event) => event.id)).toEqual(["save"]);
    expect(events.at(-1)).toMatchObject({ type: "final", text: "好了" });
  });

  it("「最近操作」页签：框架自己记每一步 —— 成功 / 失败都在，业务不用再接线", async () => {
    const onRun = vi.fn();
    const { wrapper } = setup({
      host: { onRun },
      // 一次成功（save）+ 一次模型猜错（ghost 不在动作清单里）：两种都要留痕
      turns: [{ calls: [{ tool: "save" }, { tool: "ghost" }] }, { content: "做完了。" }],
    });

    await launcher(wrapper).trigger("click");
    await say(wrapper, "保存一下");
    await waitFor(() => wrapper.find(".dock__chat").text().includes("做完了。"));

    // 徽标：两次动作，其中一次失败 → 标红
    const badge = wrapper.find(".dock__tabs .dock__badge");
    expect(badge.text()).toBe("2");
    expect(badge.classes()).toContain("is-bad");

    // 切到「最近操作」：对话区让位，动作一条一行
    const activityTab = wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("最近操作"))!;
    await activityTab.trigger("click");
    expect(wrapper.find(".dock__chat").exists()).toBe(false);

    const rows = wrapper.findAll(".dock__activity li");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain("save");
    expect(rows[0]!.text()).toContain("成功");
    expect(rows[1]!.text()).toContain("ghost");
    expect(rows[1]!.text()).toContain("失败");
    expect(rows[1]!.find(".dock__state").classes()).toContain("is-bad");

    // 切回来，聊天记录还在（页签只是换视图，不是另一条会话）
    await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("对话"))!.trigger("click");
    expect(wrapper.find(".dock__chat").text()).toContain("做完了。");
  });

  it("「最近操作」页签：还没有动作时给出解释，而不是空白", async () => {
    const { wrapper } = setup();
    await launcher(wrapper).trigger("click");
    await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("最近操作"))!.trigger("click");

    expect(wrapper.findAll(".dock__tabs .dock__badge")).toHaveLength(0);
    expect(wrapper.find(".dock__activity").text()).toContain("还没有动作");
  });
});
