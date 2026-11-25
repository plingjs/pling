import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";
import { pacing } from "../demo/pacing";
import { DEFAULT_NOTE } from "../demo/replay-args";
import { activity } from "../src/data/activity";

/**
 * 端到端（不联网）：**这个演示页面自己**。
 *
 * 挂的是 `demo/App.vue` —— 开发者真正会写的那份代码（业务 + 一个 `<AgentDock />`）。
 * 模型是演示自带的脚本模型，其余全是真的：注册表、会话、事件流、闸门、浮窗、
 * 「运行」页签、真实的订单组件与编辑弹窗。
 *
 * 这条用例过了，说明「一个标签接完」在 016 这种带弹窗的页面上也是通的：
 * 业务侧只需要 `v-tool`、背景的 `:inert`，加上一个标签。
 */
function setup() {
  // 演示节奏调成 0：同一条路径，不真等
  pacing.stepDelayMs = 0;
  pacing.minActionIntervalMs = 0;
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { wrapper };
}

const launcher = (wrapper: ReturnType<typeof setup>["wrapper"]) => wrapper.find(".dock__launcher");
const chatText = (wrapper: ReturnType<typeof setup>["wrapper"]) => wrapper.find(".dock__chat").text();
const tab = (wrapper: ReturnType<typeof setup>["wrapper"], name: string) =>
  wrapper.findAll(".dock__tabs button").find((button) => button.text().includes(name))!;
const quick = (wrapper: ReturnType<typeof setup>["wrapper"], label: string) =>
  wrapper.findAll(".dock__quick button").find((button) => button.text().includes(label))!;
const runTask = async (wrapper: ReturnType<typeof setup>["wrapper"], label: string) => {
  await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
  const task = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
    .find((button) => button.text().includes(label));
  if (!task) throw new Error(`未找到任务：${label}`);
  await task.trigger("click");
};
const firstRow = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
  wrapper.findAll("tbody tr").map((row) => row.attributes("data-order"))[0];

async function waitFor(read: () => boolean, timeoutMs = 20_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

beforeEach(() => {
  activity.splice(0, activity.length);
});

afterEach(() => {
  pacing.stepDelayMs = 600;
  pacing.minActionIntervalMs = 500;
});

describe("demo 页面：业务 + 一个 <AgentDock />", () => {
  it("默认只有一个悬浮按钮；点开是浮窗，里面两个页签、没有确认开关", async () => {
    const { wrapper } = setup();
    expect(launcher(wrapper).text()).toContain("问助手");
    expect(wrapper.find(".dock__panel").exists()).toBe(false);

    await launcher(wrapper).trigger("click");
    const tabs = wrapper.findAll(".dock__tabs button").map((button) => button.text());
    expect(tabs[0]).toContain("对话");
    expect(tabs[1]).toContain("运行");
    // 「要不要问」是动作声明的事，不需要用户自己开一个开关
    expect(wrapper.find(".dock__gate input").exists()).toBe(false);
  });

  it("点一个任务 → 脚本模型连续动作 → 业务真的变了，两个视角都记下来了", async () => {
    const { wrapper } = setup();
    expect(firstRow(wrapper)).toBe("SO-1042"); // 默认：金额从高到低

    await launcher(wrapper).trigger("click");
    await quick(wrapper, "把订单按金额从低到高排序").trigger("click");
    await waitFor(() => firstRow(wrapper) === "SO-1001");
    // 业务 DOM 先变、事件后到（S3 起执行流水线要等 DOM 落定再取变更证据的快照）——
    // 断言什么就等什么，别拿 DOM 当事件的替身
    await waitFor(() => activity.some((entry) => entry.id === "toggle_sort"));

    // 视角一：业务自己的审计（App.vue 接 @event 记的）
    expect(activity[0]).toMatchObject({ id: "toggle_sort", ok: true });

    // 视角二：浮窗「运行」—— 框架从会话事件流里读出来的，业务一行都没接
    await tab(wrapper, "运行").trigger("click");
    const rows = wrapper.findAll(".dock__activity li");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain("toggle_sort");
    expect(rows[0]!.text()).toContain("成功");
  }, 30_000); // 挂载整页 + 多轮脚本在 CI 并发下会超过 vitest 的默认 5s

  it("「编辑 SO-1002 的备注（弹窗）」整条链路：搜出来 → 开弹窗 → 填 → 保存并关闭", async () => {
    const { wrapper } = setup();

    await launcher(wrapper).trigger("click");
    await runTask(wrapper, "编辑 SO-1002");
    await waitFor(() => chatText(wrapper).includes("备注已保存，弹窗已关闭。"));

    // 弹窗真的关了（不是「模型说关了」），备注落在业务数据上
    expect(wrapper.find(".dialog").exists()).toBe(false);
    expect(wrapper.find('tr[data-order="SO-1002"] td.note').text()).toBe(DEFAULT_NOTE);

    // 每步都留痕：框架的「运行」与业务审计看到的是同一批动作
    await tab(wrapper, "运行").trigger("click");
    const ids = wrapper.findAll(".dock__activity li code").map((code) => code.text());
    expect(ids).toContain("dialog_note");
    expect(ids).toContain("dialog_save");
    expect(activity.some((entry) => entry.id === "edit@order:SO-1002" && entry.ok)).toBe(true);
  }, 30_000);

  it("「给列表第一位客户打电话」：模型只拿到 {{p:…}}，业务拿到真号码", async () => {
    const { wrapper } = setup();

    await launcher(wrapper).trigger("click");
    await runTask(wrapper, "给列表第一位客户打电话");
    // 等「模型说了最后一句」而不是等业务日志：业务在 run 里就记了，事件是后到的
    await waitFor(() => chatText(wrapper).includes("已经拨通"));
    await waitFor(() => activity.some((entry) => entry.id.startsWith("call@order:")));

    // 业务真的拨了号（用的是还原后的真值，展示成遮罩）
    const called = activity.find((entry) => entry.id.startsWith("call@order:"));
    expect(called?.detail).toBe("已拨打 138****5754");

    // 对话里不能出现真号码 —— 模型从头到尾没见过它
    const text = chatText(wrapper);
    expect(text).toContain("已经拨通");
    expect(text).not.toContain("13810005754");
  }, 30_000);

  it("用户看得见真值：运行里的参数把代号还原，业务/历史仍是代号", async () => {
    const { wrapper } = setup();

    await launcher(wrapper).trigger("click");
    await runTask(wrapper, "给列表第一位客户打电话");
    await waitFor(() => activity.some((entry) => entry.id === "call@order:SO-1042"));

    await tab(wrapper, "运行").trigger("click");
    const args = wrapper.findAll(".dock__args").map((node) => node.text()).join("\n");
    expect(args).toContain("13810005754");
    expect(args).not.toContain("{{p:");
  }, 30_000);
});
