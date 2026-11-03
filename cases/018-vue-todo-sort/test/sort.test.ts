import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createRegistry } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";
import { createTodos } from "../src/composables/todos";
import type { Todo } from "../src/types";

/**
 * 018 的主角：**排序**。
 *
 * 两件事必须一起成立，这个功能才算「接进 agent」了：
 *   1. 人拖得动（拖拽是手势，纯业务）；
 *   2. 拖完之后**模型看到的就是新顺序** —— 记录（`v-record`）是按 DOM 位置排的（017 做的），
 *      所以这里盯的是「拖完快照里的顺序跟着变」。少了第 2 条，模型下一轮还会说「第一条是 X」，
 *      而用户看着第一条是 Y。
 *
 * 顺序的**唯一**实现是 `todos.moveToIndex`：拖拽、上移/下移、agent 的 `reorder` 动作
 * 以后都调它。所以下面先单测它，再验拖拽这条交互链。
 */

const seed: Todo[] = [
  { id: "t1", text: "写周报", done: false, priority: "high", createdAt: 0 },
  { id: "t2", text: "买猫粮", done: true, priority: "low", createdAt: 1 },
  { id: "t3", text: "预约牙医", done: false, priority: "normal", createdAt: 2 },
  { id: "t4", text: "遛狗", done: false, priority: "normal", createdAt: 3 },
];

const make = () => createTodos({ initial: seed, persist: false });
const ids = (todos: ReturnType<typeof make>): string[] => todos.items.value.map((todo) => todo.id);

beforeEach(() => {
  localStorage.clear();
});

describe("moveToIndex：位置怎么算（0 起，越界夹回来）", () => {
  it("挪到中间 / 最前 / 最后", () => {
    const todos = make();

    expect(todos.moveToIndex("t1", 2)).toBe(true);
    expect(ids(todos)).toEqual(["t2", "t3", "t1", "t4"]);

    expect(todos.moveToIndex("t4", 0)).toBe(true);
    expect(ids(todos)).toEqual(["t4", "t2", "t3", "t1"]);

    expect(todos.moveToIndex("t4", 3)).toBe(true);
    expect(ids(todos)).toEqual(["t2", "t3", "t1", "t4"]);
  });

  it("越界不报错、夹到两头（模型给的数字不可信，业务得自己兜）", () => {
    const todos = make();

    expect(todos.moveToIndex("t3", -5)).toBe(true); // 夹到第 0 位
    expect(ids(todos)).toEqual(["t3", "t1", "t2", "t4"]);

    expect(todos.moveToIndex("t3", 99)).toBe(true); // 夹到最后
    expect(ids(todos)).toEqual(["t1", "t2", "t4", "t3"]);

    // 夹完正好是原位 → 不再假装动过（true/false 是「变没变」，调用方据此决定要不要记一笔）
    expect(todos.moveToIndex("t1", -5)).toBe(false);
    expect(ids(todos)).toEqual(["t1", "t2", "t4", "t3"]);
  });

  it("原地不动 / 不存在的 id：返回 false，列表一点不变", () => {
    const todos = make();

    expect(todos.moveToIndex("t2", 1)).toBe(false);
    expect(todos.moveToIndex("t404", 0)).toBe(false);
    expect(ids(todos)).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("moveTo 是给人看的 1-based（模型说「第 1 位」时不用自己 -1）", () => {
    const todos = make();

    expect(todos.moveTo("t3", 1)).toBe(true);
    expect(ids(todos)).toEqual(["t3", "t1", "t2", "t4"]);
    expect(todos.moveTo("t3", 4)).toBe(true);
    expect(ids(todos)).toEqual(["t1", "t2", "t4", "t3"]);
  });

  it("只动顺序，别的一个字段都不碰（不是重建对象）", () => {
    const todos = make();
    const before = todos.items.value.find((todo) => todo.id === "t2")!;

    todos.moveToIndex("t2", 0);
    expect(todos.items.value.find((todo) => todo.id === "t2")).toBe(before);
    expect(before).toMatchObject({ text: "买猫粮", done: true, priority: "low", createdAt: 1 });
  });
});

/** 挂真页面（拖拽要在真 DOM 上验：手柄、行、事件都得真存在） */
function page() {
  localStorage.clear();
  const registry = createRegistry();
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, registry });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

const domIds = (wrapper: ReturnType<typeof page>["wrapper"]): string[] =>
  wrapper.findAll("li.item").map((row) => row.find(".item__text").text());
const rowByText = (wrapper: ReturnType<typeof page>["wrapper"], text: string) =>
  wrapper.findAll("li.item").find((row) => row.text().includes(text))!;
const recordsOf = (pi: ReturnType<typeof page>["pi"]) => pi.registry.snapshot().records;

/** 一次完整的拖拽：从「给猫买猫粮」那一行的手柄拖到「预约牙医」那一行上，然后松手 */
async function dragTo(wrapper: ReturnType<typeof page>["wrapper"], from: string, to: string): Promise<void> {
  const handle = rowByText(wrapper, from).find(".item__handle");
  const target = rowByText(wrapper, to);
  await handle.trigger("dragstart");
  await target.trigger("dragover");
  await target.trigger("drop");
  await handle.trigger("dragend");
  await nextTick();
}

describe("拖拽排序：手势 → 顺序（业务侧，零框架参与）", () => {
  it("把一行拖到另一行上：列表顺序真的变了（页面上看得见）", async () => {
    const { wrapper } = page();
    expect(domIds(wrapper)).toEqual([
      "读完《设计数据密集型应用》第 3 章",
      "把周报发给团队",
      "评审支付接口设计",
      "给猫买猫粮",
      "预约牙医",
      "退掉上个月多买的显示器支架",
    ]);

    await dragTo(wrapper, "给猫买猫粮", "评审支付接口设计");

    expect(domIds(wrapper)).toEqual([
      "读完《设计数据密集型应用》第 3 章",
      "把周报发给团队",
      "给猫买猫粮",
      "评审支付接口设计",
      "预约牙医",
      "退掉上个月多买的显示器支架",
    ]);
  });

  it("拖完之后**模型看到的顺序也是新的**（记录按 DOM 位置排，这是 017 打的地基）", async () => {
    const { pi, wrapper } = page();
    expect(recordsOf(pi).map((record) => record.id)).toEqual(["t1", "t2", "t3", "t4", "t5", "t6"]);

    await dragTo(wrapper, "给猫买猫粮", "读完《设计数据密集型应用》第 3 章");

    // t4 跑到最前面 —— 快照里的顺序、以及它带的字段，都跟着走
    const records = recordsOf(pi);
    expect(records.map((record) => record.id)).toEqual(["t4", "t1", "t2", "t3", "t5", "t6"]);
    expect(records[0]!.fields.内容).toBe("给猫买猫粮");
  });

  it("拖拽中：那一条有 is-dragging，落点那一行有 is-over；松手后都清掉", async () => {
    const { wrapper } = page();
    const handle = rowByText(wrapper, "给猫买猫粮").find(".item__handle");
    const target = rowByText(wrapper, "预约牙医");

    await handle.trigger("dragstart");
    expect(rowByText(wrapper, "给猫买猫粮").classes()).toContain("is-dragging");

    await target.trigger("dragover");
    expect(rowByText(wrapper, "预约牙医").classes()).toContain("is-over");

    await handle.trigger("dragend");
    await nextTick();
    expect(wrapper.find("li.item.is-dragging").exists()).toBe(false);
    expect(wrapper.find("li.item.is-over").exists()).toBe(false);
  });

  it("拖到自己身上 / 松手时不换位：顺序不变（不是「每次都重排一遍」）", async () => {
    const { wrapper } = page();
    const before = domIds(wrapper);

    await dragTo(wrapper, "给猫买猫粮", "给猫买猫粮");

    expect(domIds(wrapper)).toEqual(before);
  });

  it("连拖两次累积生效（活体重排：拖到哪就是哪，不用先想好落点）", async () => {
    const { wrapper } = page();

    await dragTo(wrapper, "退掉上个月多买的显示器支架", "给猫买猫粮");
    expect(domIds(wrapper)[3]).toBe("退掉上个月多买的显示器支架");

    await dragTo(wrapper, "退掉上个月多买的显示器支架", "读完《设计数据密集型应用》第 3 章");
    expect(domIds(wrapper)[0]).toBe("退掉上个月多买的显示器支架");
  });

  it("筛选状态下也拖得动：位置按**完整列表**算，但一条都不会丢（已知限制，先钉住行为）", async () => {
    const { pi, wrapper } = page();

    // 只看「未完成」：t1 / t3 / t4 / t5 在页面上，t2 / t6 不在
    const activeFilter = wrapper.findAll("button").find((button) => button.text().includes("未完成"))!;
    await activeFilter.trigger("click");
    expect(domIds(wrapper)).toHaveLength(4);

    await dragTo(wrapper, "预约牙医", "给猫买猫粮");

    // 全量列表里 t5 落到了 t4 原来的位置（t4 → t5 的交换是全量意义上的）
    expect(pi.registry.snapshot().recordsTotal).toBe(4); // 记录跟 DOM 同一条链：不在屏幕上的行没有记录

    await wrapper.findAll("button").find((button) => button.text().includes("全部"))!.trigger("click");
    await nextTick();
    expect(recordsOf(pi).map((record) => record.id)).toEqual(["t1", "t2", "t3", "t5", "t4", "t6"]);
  });
});
