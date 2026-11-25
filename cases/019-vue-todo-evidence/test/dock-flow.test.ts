import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createReplayLlm } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";

/**
 * 端到端（不联网）：**这个演示页面自己**。
 *
 * 挂的是 `demo/App.vue` —— 也就是开发者真正会写的那份代码（业务 + 一个 `<AgentDock />`）。
 * 模型换成脚本模型，其余全是真的：注册表、会话、事件流、闸门、悬浮面板、真实的 Todo 组件。
 * 这条用例过了，说明「一个标签接完」这条路是通的。
 *
 * 真模型版本在 real-model.test.ts（默认跳过）。
 */
function setup(turns: Parameters<typeof createReplayLlm>[0]) {
  localStorage.clear();
  const pi = createPling({
    ui: { locale: "zh-CN" },
    onWarn: () => {},
    // 应用级接线：模型换成一个脚本模型（真实项目里这份配置来自 .env.local）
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

describe("demo 页面：业务 + 一个 <AgentDock />", () => {
  it("页面加载后只有一个悬浮按钮，没有别的接线代码要跑", () => {
    const { wrapper } = setup([{ content: "好" }]);
    expect(wrapper.find(".dock__launcher").text()).toContain("问助手");
    expect(wrapper.find(".dock__panel").exists()).toBe(false);
    expect(texts(wrapper)).toHaveLength(6);
  });

  it("点开 → 说一句话 → 连续多步 → 左边的列表真的变了", async () => {
    const { wrapper } = setup([
      {
        calls: [
          { tool: "toggle@t4" },
          { tool: "composer_text", args: { text: "周五团建" } },
          { tool: "composer_submit" },
        ],
      },
      { content: "已完成：勾掉了「给猫买猫粮」，并新增「周五团建」。" },
    ]);

    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue("把「给猫买猫粮」标记为完成，然后新增一条「周五团建」");
    await wrapper.find(".dock__chat form").trigger("submit");

    await waitFor(() => texts(wrapper).includes("周五团建"));
    // 列表先变，模型那句总结后到 —— 等它收口再断言对话内容
    await waitFor(() => wrapper.find(".dock__chat .line.final").exists());
    await nextTick();

    expect(texts(wrapper)[0]).toBe("周五团建");
    expect(wrapper.findAll("li.item").find((row) => row.text().includes("给猫买猫粮"))!.classes()).toContain("is-done");

    // 对话页签里只有人话：模型那句总结在，`composer_text{"text":"…"}` 这种流水不在
    expect(wrapper.find(".dock__chat").text()).toContain("已完成：勾掉了「给猫买猫粮」，并新增「周五团建」。");
    expect(wrapper.find(".dock__chat .line.call").exists()).toBe(false);
    expect(wrapper.find(".dock__chat .line.result").exists()).toBe(false);

    // 动作、说明、模型原样填的参数都在「运行」里（一步一条，业务一行代码都不用接）
    await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("运行"))!.trigger("click");
    const rows = wrapper.findAll(".dock__activity li");
    expect(rows.map((row) => row.find("code").text())).toEqual(["toggle@t4", "composer_text", "composer_submit"]);
    expect(rows[1]!.find(".dock__desc").text()).toContain("输入要新增的待办内容");
    expect(rows[1]!.find(".dock__args").text()).toBe('{"text":"周五团建"}');
    expect(rows.map((row) => row.find(".dock__state").text())).toEqual(["成功", "成功", "成功"]);
  });

  it("推荐指令 + 危险动作：停下来等人批准，批了才真的执行", async () => {
    const { wrapper } = setup([{ calls: [{ tool: "clear_completed" }] }, { content: "清掉了 2 条。" }]);
    await wrapper.find(".dock__launcher").trigger("click");

    const buttons = wrapper.findAll(".dock__quick button");
    expect(buttons.map((button) => button.text())).toContain("把已完成的待办都清掉");
    await buttons[1]!.trigger("click");

    // `clear_completed` 声明的是 danger → 默认就要问。
    // 「要不要问」在 `v-tool` 里，不需要用户自己去开一个开关。
    await waitFor(() => wrapper.find(".confirm").exists());
    expect(texts(wrapper)).toHaveLength(6); // 没批准之前一条都没删
    expect(wrapper.find(".confirm").text()).toContain("危险操作");

    const approve = wrapper.findAll(".confirm button").find((button) => button.text().includes("批准本次"))!;
    await approve.trigger("click");

    await waitFor(() => texts(wrapper).length === 4);
    expect(texts(wrapper)).not.toContain("把周报发给团队");
  });

  it("写操作也可以要求确认（confirm: true）：批量动作停下来等人点头", async () => {
    // `toggle_all` 是 write（默认不问），但它一次改的是整张列表 —— 声明里写了 confirm: true
    const { wrapper } = setup([{ calls: [{ tool: "toggle_all" }] }, { content: "好了" }]);
    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue("把所有待办标记为完成");
    await wrapper.find(".dock__chat form").trigger("submit");

    await waitFor(() => wrapper.find(".confirm").exists());
    expect(wrapper.findAll("li.item.is-done")).toHaveLength(2); // 初始只有 2 条已完成，没批就什么都没做

    const approve = wrapper.findAll(".confirm button").find((button) => button.text().includes("批准本次"))!;
    await approve.trigger("click");

    await waitFor(() => wrapper.findAll("li.item.is-done").length === 6);
  });

  it("无害动作不问：勾选完成 / 新增一条都是直接执行", async () => {
    // 同一条任务链里 `toggle@t4` 与 `composer_*` 都声明了 `confirm: false`
    // （纯视图 / 可逆的小动作），所以全程不该出现确认面板 —— 用户不会被反复打断。
    const { wrapper } = setup([
      { calls: [{ tool: "toggle@t4" }, { tool: "composer_text", args: { text: "周五团建" } }, { tool: "composer_submit" }] },
      { content: "好。" },
    ]);

    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue("勾掉「给猫买猫粮」，再加一条「周五团建」");
    await wrapper.find(".dock__chat form").trigger("submit");

    await waitFor(() => texts(wrapper).includes("周五团建"));
    expect(wrapper.find(".confirm").exists()).toBe(false);
  });
});
