import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createRegistry } from "@plingjs/core";
import { renderPageContext } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * 017 起的能力：`v-record` 把列表里的**每一行待办**变成模型读得到的记录。
 *
 * 业务只加了一行（`src/components/TodoItem.vue` 的 `<li v-record="{…}">`），换来的是：
 * 模型知道每一条待办的内容 / 是否完成 / 优先级，于是能「基于数据判断」
 * （「把优先级最高的一件事标记完成」），而不是照着动作清单点名（「删 t4」）。
 */
function setup(options: { recordLimits?: { maxRecords?: number } } = {}) {
  localStorage.clear();
  const registry = createRegistry({ recordLimits: options.recordLimits });
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, registry });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

const snapshotOf = (pi: ReturnType<typeof setup>["pi"]) => pi.registry.snapshot();
const recordsOf = (pi: ReturnType<typeof setup>["pi"]) => snapshotOf(pi).records;
const recordOf = (pi: ReturnType<typeof setup>["pi"], id: string) =>
  recordsOf(pi).find((record) => record.id === id)!;

const rowByText = (wrapper: ReturnType<typeof setup>["wrapper"], text: string) =>
  wrapper.findAll("li.item").find((row) => row.text().includes(text))!;

describe("v-record：6 条待办", () => {
  it("每一行都进了快照，字段就是那一行的业务数据", () => {
    const { pi } = setup();
    const rows = recordsOf(pi);

    expect(rows.map((row) => row.id)).toEqual(["t1", "t2", "t3", "t4", "t5", "t6"]);
    expect(rows[0]).toMatchObject({ id: "t1", source: "declared" });
    expect(rows[0]!.fields).toMatchObject({ 内容: "读完《设计数据密集型应用》第 3 章", 已完成: false, 优先级: "高" });
  });

  it("只暴露挑出来的字段：`createdAt` 这种对判断没用的不喂给模型（省 token，也没有歧义）", () => {
    const { pi } = setup();
    const fields = recordOf(pi, "t4").fields;

    expect(Object.keys(fields)).toEqual(["内容", "已完成", "优先级"]);
    expect(fields).not.toHaveProperty("createdAt");
    expect(fields).not.toHaveProperty("id");
    expect(fields.内容).toBe("给猫买猫粮");
  });

  it("字段是实时读的：走业务自己的控件，改完记录立刻是新值", async () => {
    const { pi, wrapper } = setup();
    const row = rowByText(wrapper, "给猫买猫粮");

    await row.find(".item__check").setValue(true);
    await nextTick();
    expect(recordOf(pi, "t4").fields.已完成).toBe(true);

    await row.find(".item__priority").setValue("high");
    await nextTick();
    expect(recordOf(pi, "t4").fields.优先级).toBe("高");

    // 编辑文本（双击进入编辑态 → 保存）后，模型看到的新内容
    await row.find(".item__text").trigger("dblclick");
    await nextTick();
    await row.find(".item__edit").setValue("给猫买罐头");
    await row.find(".item__edit").trigger("keydown.enter");
    await nextTick();
    expect(recordOf(pi, "t4").fields.内容).toBe("给猫买罐头");
  });

  it("列表被搜索 / 筛选收窄时，记录跟着 DOM 一起收窄（看到的就是此刻这一页）", async () => {
    const { pi, wrapper } = setup();

    await wrapper.find(".toolbar__query").setValue("猫");
    await nextTick();
    expect(recordsOf(pi).map((row) => row.id)).toEqual(["t4"]);

    await wrapper.find(".toolbar__query").setValue("");
    await nextTick();
    const done = wrapper.findAll(".toolbar__filter").find((button) => button.text().startsWith("已完成"))!;
    await done.trigger("click");
    await nextTick();

    expect(recordsOf(pi).map((row) => row.id)).toEqual(["t2", "t6"]);
    expect(snapshotOf(pi).recordsTotal).toBe(2);
  });

  it("没有 v-record 的行不进快照；上限之外的只报数（模型不会以为「就这些」）", () => {
    const { pi } = setup({ recordLimits: { maxRecords: 4 } });

    expect(recordsOf(pi)).toHaveLength(4);
    expect(snapshotOf(pi).recordsTotal).toBe(6);

    // 反证：一个页面上没有任何 v-record 时，`records` 是空的
    const bare = createRegistry();
    expect(bare.snapshot().records).toEqual([]);
    expect(bare.snapshot().recordsTotal).toBe(0);
  });
});

describe("模型上下文里的行数据", () => {
  it("有「这一页的行数据」段，且明说行内动作怎么对上记录 id（S2b 起是「用 record 填」）", () => {
    const { pi } = setup();
    const context = renderPageContext(snapshotOf(pi));

    expect(context).toContain("## Records on this page (6 total, showing 6)");
    // S2b：6 行 × 5 个行内动作已经折叠成 5 条模板 —— 提示不再是「看 id 的后半截」，
    // 而是「用参数 record 填这些 id」（例子仍然从快照里现取第一行）
    expect(context).toContain(
      "Row actions are folded by type: pass a row id as the record argument (for example, record: t1 acts on the row with id t1). Offscreen targets are scrolled into view automatically.",
    );
    expect(context).not.toContain("The id after");
    expect(context).toContain("- 4. t4: 内容 给猫买猫粮; 已完成 false; 优先级 低"); // 序号 = 页面顺序（位置类参数靠它）
  });

  it("没有 v-record 的页面：整段不出现（不占 token，也不给一个空的世界观）", () => {
    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
    expect(renderPageContext(pi.registry.snapshot())).not.toContain("## Records on this page");
  });
});

async function waitFor(read: () => boolean, timeoutMs = 20_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("演示页面：一条由「数据」驱动的任务", () => {
  it("「把优先级最高的一件事标记完成」：先按记录算出目标，再操作它", async () => {
    const { default: App } = await import("../demo/App.vue");
    const { pacing } = await import("../demo/pacing");
    pacing.stepDelayMs = 0;
    pacing.minActionIntervalMs = 0;
    // 单测不联网：即使 `.env.local` 里配了真模型，也让演示走自带的脚本模型
    pacing.preferRealModel = false;

    localStorage.clear();
    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });

    const isDone = (text: string) => rowByText(wrapper, text).classes().includes("is-done");

    await wrapper.find(".dock__launcher").trigger("click");
    const button = wrapper.findAll(".dock__quick button").find((item) => item.text().includes("优先级最高"))!;
    await button.trigger("click");
    await waitFor(() => wrapper.find(".dock__chat").text().includes("已标记完成"));

    // 业务真的变了：t1（「读完《设计数据密集型应用》第 3 章」，高优先级、未完成）被勾掉
    expect(isDone("读完《设计数据密集型应用》第 3 章")).toBe(true);
    // 而且不是勾错人：另一条高优先级的 t3 没动
    expect(isDone("评审支付接口设计")).toBe(false);

    // 浮窗「运行」里能看到它：读记录 → 决策 → 勾选
    await wrapper.findAll(".dock__tabs button").find((item) => item.text().includes("运行"))!.trigger("click");
    const ids = wrapper.findAll(".dock__activity li code").map((code) => code.text());
    expect(ids).toContain("toggle@t1");
  });

  it("「把「给猫买猫粮」改成高优先级」：目标按名字在记录里找，不是脚本里写死的 id", async () => {
    const { default: App } = await import("../demo/App.vue");
    const { pacing } = await import("../demo/pacing");
    pacing.stepDelayMs = 0;
    pacing.minActionIntervalMs = 0;
    pacing.preferRealModel = false;

    localStorage.clear();
    const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {} });
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });

    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue("把「给猫买猫粮」改成高优先级");
    await wrapper.find(".dock__chat form").trigger("submit");
    await waitFor(() => wrapper.find(".dock__chat").text().includes("现在是高优先级"));

    expect(rowByText(wrapper, "给猫买猫粮").classes()).toContain("item--high");
    expect(recordOf(pi, "t4").fields.优先级).toBe("高");
  });
});
