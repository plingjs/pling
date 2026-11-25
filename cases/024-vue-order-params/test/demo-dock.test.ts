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
  // 本地 `.env.local` 配了真模型也不能影响这组用例：这里测的是脚本模型 + 接线，不联网。
  pacing.preferRealModel = false;
});

afterEach(() => {
  pacing.stepDelayMs = 600;
  pacing.minActionIntervalMs = 500;
  pacing.preferRealModel = true;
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
  });

  it("「编辑 SO-1002 的备注（弹窗）」整条链路：搜出来 → 开弹窗 → 填 → 保存并关闭", async () => {
    const { wrapper } = setup();

    await launcher(wrapper).trigger("click");
    await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
    const guidedTask = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
      .find((button) => button.text().includes("（对照）一步步做同一件事"));
    expect(guidedTask).toBeDefined();
    await guidedTask!.trigger("click");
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
  });

  it("★ 一条流程：一次工具调用走完 8 步，「运行」只有一行（点开是逐步明细）", async () => {
    const { wrapper } = setup();

    await launcher(wrapper).trigger("click");
    await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
    const task = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
      .find((button) => button.text().includes("一条流程"));
    expect(task).toBeDefined();
    await task!.trigger("click");
    await waitFor(() => chatText(wrapper).includes("备注已写入"));

    // 业务真的变了：备注写进去了、弹窗没留下、搜索框清干净了（收尾状态也是流程的一部分）
    expect(wrapper.find('tr[data-order="SO-1002"] td.note').text()).toBe("约吃饭");
    expect(wrapper.find(".dialog").exists()).toBe(false);
    expect((wrapper.find('input[placeholder="订单号 / 客户"]').element as HTMLInputElement).value).toBe("");

    await tab(wrapper, "运行").trigger("click");
    const rows = wrapper.findAll(".dock__activity li");
    // 一次业务操作 = 一行（对照组的 5 轮就是 5 行）
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain("fill_note");
    // 明细里摊开它替你走的每一步 —— 出事了查得到
    expect(rows[0]!.text()).toContain("流程 8/8 步");
    expect(rows[0]!.text()).toContain("保存并关闭弹窗✓");

    // 控制台的读数：模型此刻看到的清单标签就是「流程: N 步」
    const consoleText = wrapper.find(".console").text();
    expect(consoleText).toContain("复合动作");
    expect(consoleText).toContain("fill_note (flow:8 steps / write)");
    expect(consoleText).toContain("delete_order (flow:6 steps / danger)");
  });

  it("★ 024：带约束的流程（状态 + 回款日 + 备注）一次调用写完，控制台能看到选项数量", async () => {
    const { wrapper } = setup();

    await launcher(wrapper).trigger("click");
    await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
    const guidedTask = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
      .find((button) => button.text().includes("回款日"));
    expect(guidedTask).toBeDefined();
    await guidedTask!.trigger("click");
    await waitFor(() => chatText(wrapper).includes("已更新"));

    const cells = wrapper.findAll('tr[data-order="SO-1002"] td').map((cell) => cell.text());
    expect(cells[3]).toBe("已通过");
    expect(cells[4]).toBe("催款");
    expect(cells[5]).toBe("2026-11-30");
    expect((wrapper.find('input[placeholder="订单号 / 客户"]').element as HTMLInputElement).value).toBe("");

    await tab(wrapper, "运行").trigger("click");
    const rows = wrapper.findAll(".dock__activity li");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain("update_order");
    expect(rows[0]!.text()).toContain("流程 10/10 步");

    // 模型看到的 schema：订单号是「当前 42 个可选值」，状态 3 项，回款日是真实日期，备注 ≤20 字
    const consoleText = wrapper.find(".console").text();
    expect(consoleText).toContain("带约束的参数");
    expect(consoleText).toContain("update_order（orderId:42 项");
    expect(consoleText).toContain("status:3 项");
    expect(consoleText).toContain("due:真实日期");
    expect(consoleText).toContain("note:≤20 字");
  });

  it("★ 024：非法参数在执行前被拒，页面没有任何副作用", async () => {
    const { wrapper } = setup();

    await launcher(wrapper).trigger("click");
    await wrapper.find(".pling-dock__action-wrap > button").trigger("click");
    const invalidTask = wrapper.findAll('.pling-dock__actions-menu [role="menuitem"]')
      .find((button) => button.text().includes("13-40"));
    expect(invalidTask).toBeDefined();
    await invalidTask!.trigger("click");
    await waitFor(() => chatText(wrapper).includes("INVALID_PARAMS"));

    // 没有打开弹窗、没有动搜索框、也没有改到订单
    expect(wrapper.find(".dialog").exists()).toBe(false);
    expect((wrapper.find('input[placeholder="订单号 / 客户"]').element as HTMLInputElement).value).toBe("");
    expect(wrapper.find('tr[data-order="SO-1002"] td.note').text()).toBe("—");

    // 运行里留下的是「失败」，而不是一串做了一半的步骤
    await tab(wrapper, "运行").trigger("click");
    const rows = wrapper.findAll(".dock__activity li");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain("update_order");
    expect(rows[0]!.text().toLowerCase()).toContain("失败");
  });
});
