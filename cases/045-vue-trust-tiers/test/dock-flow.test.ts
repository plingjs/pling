import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createReplayLlm } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";
import { tasks } from "../demo/scripted-llm";

/** 端到端：挂真实的 demo/App.vue，只把模型换成脚本；其余全是框架与业务。 */
function setup(turns: Parameters<typeof createReplayLlm>[0]) {
  localStorage.clear();
  const pi = createPling({
    ui: { locale: "zh-CN" },
    onWarn: () => {},
    agent: { config: { baseUrl: "/llm/v1", model: "replay-model" }, llm: createReplayLlm(turns) },
  });
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

const texts = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
  wrapper.findAll("li.item").map((row) => row.find(".item__text").text());

async function waitFor(read: () => boolean, timeoutMs = 10_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

async function ask(wrapper: ReturnType<typeof setup>["wrapper"], text: string): Promise<void> {
  await wrapper.find(".dock__launcher").trigger("click");
  await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue(text);
  await wrapper.find(".dock__chat form").trigger("submit");
}

describe("demo 页面：业务 + 一个 <AgentDock />", () => {
  it("页面加载后只有一个悬浮按钮；图例显示三档都在这份 registry 里", () => {
    const { wrapper } = setup([{ content: "好" }]);
    expect(wrapper.find(".dock__launcher").text()).toContain("问助手");
    expect(wrapper.find(".dock__panel").exists()).toBe(false);
    expect(texts(wrapper)).toHaveLength(6);

    const legend = wrapper.find(".trust").text();
    expect(legend).toContain("直接执行");
    expect(legend).toContain("首次确认");
    expect(legend).toContain("每次确认");
    expect(legend).toContain("没有审批后端");
  });

  it("直接执行档：勾选待办不弹确认，业务真的变了", async () => {
    const { wrapper } = setup([{ calls: [{ tool: "toggle@t4" }] }, { content: "已勾选。" }]);
    await ask(wrapper, "勾掉给猫买猫粮");

    await waitFor(() => wrapper.findAll("li.item.is-done").length === 3);
    expect(wrapper.find(".confirm").exists()).toBe(false);
  });

  it("首次确认档：批量动作停下来等人点头，批准后整张列表改变", async () => {
    const { wrapper } = setup([{ calls: [{ tool: "toggle_all" }] }, { content: "完成。" }]);
    await ask(wrapper, "把所有待办标记完成");

    await waitFor(() => wrapper.find(".confirm").exists());
    expect(wrapper.find(".confirm").text()).toContain("需要你确认");
    expect(wrapper.find(".confirm").text()).toContain("本次会话内始终允许");
    expect(wrapper.findAll("li.item.is-done")).toHaveLength(2);

    const approve = wrapper.findAll(".confirm button").find((button) => button.text().includes("批准本次"))!;
    await approve.trigger("click");
    await waitFor(() => wrapper.findAll("li.item.is-done").length === 6);
  });

  it("每次确认档：danger 没有「始终允许」，批准后删除才发生", async () => {
    const { wrapper } = setup([{ calls: [{ tool: "remove@t4" }] }, { content: "删除完成。" }]);
    await ask(wrapper, "删除给猫买猫粮");

    await waitFor(() => wrapper.find(".confirm").exists());
    expect(wrapper.find(".confirm").text()).toContain("危险操作");
    expect(wrapper.find(".confirm").text()).not.toContain("本次会话内始终允许");
    expect(texts(wrapper)).toContain("给猫买猫粮");

    const approve = wrapper.findAll(".confirm button").find((button) => button.text().includes("批准本次"))!;
    await approve.trigger("click");
    await waitFor(() => !texts(wrapper).includes("给猫买猫粮"));
  });

  it("推荐指令来自 demo 的任务表，不依赖模型配置", async () => {
    const { wrapper } = setup([{ content: "好" }]);
    await wrapper.find(".dock__launcher").trigger("click");
    const labels = wrapper.findAll(".dock__quick button").map((button) => button.text());
    expect(labels).toEqual(tasks.slice(0, 3).map((task) => task.label));

    await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
    const allTasks = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
      .map((button) => button.text());
    expect(allTasks).toEqual(tasks.map((task) => task.label));
  });
});
