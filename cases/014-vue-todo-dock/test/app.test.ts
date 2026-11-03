import { mount, type VueWrapper } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

// 从「人的操作」这一侧再验一遍：点按钮、敲回车、勾选框，页面真的跟着变。
//
// 注意：013 的组件里写了 v-tool，所以挂载时必须装 pi 插件 ——
// 忘了装的话 Vue 只会打印「Failed to resolve directive: tool」，
// 页面照样能用（指令被忽略），但 agent 那边一个动作都看不到。
beforeEach(() => {
  localStorage.clear();
});

const setup = (): VueWrapper =>
  mount(TodoApp, {
    attachTo: document.body,
    global: { plugins: [createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} }).plugin] },
  });

const rows = (wrapper: VueWrapper) => wrapper.findAll("li.item");
const texts = (wrapper: VueWrapper) => rows(wrapper).map((row) => row.find(".item__text").text());
const rowByText = (wrapper: VueWrapper, text: string) =>
  rows(wrapper).find((row) => row.find(".item__text").text() === text)!;
const filterButton = (wrapper: VueWrapper, label: string) =>
  wrapper.findAll(".toolbar__filter").find((button) => button.text().startsWith(label))!;

describe("初始状态", () => {
  it("带 6 条示例数据，头部/底部计数一致", () => {
    const wrapper = setup();
    expect(rows(wrapper)).toHaveLength(6);
    expect(wrapper.find(".header__sub").text()).toBe("共 6 条 · 未完成 4 · 已完成 2");
    expect(wrapper.find(".footer__stats").text()).toBe("共 6 条 · 未完成 4 · 已完成 2");
  });

  it("筛选按钮上带着各自的数量", () => {
    const wrapper = setup();
    expect(filterButton(wrapper, "全部").text()).toBe("全部 6");
    expect(filterButton(wrapper, "未完成").text()).toBe("未完成 4");
    expect(filterButton(wrapper, "已完成").text()).toBe("已完成 2");
  });
});

describe("新增", () => {
  it("输入 + 回车，新条目出现在最上面", async () => {
    const wrapper = setup();
    await wrapper.find(".composer__input").setValue("遛狗");
    await wrapper.find("form.composer").trigger("submit");

    expect(texts(wrapper)[0]).toBe("遛狗");
    expect(rows(wrapper)).toHaveLength(7);
  });

  it("输入为空时「添加」按钮是禁用的", async () => {
    const wrapper = setup();
    expect(wrapper.find(".composer__submit").attributes("disabled")).toBeDefined();
    await wrapper.find(".composer__input").setValue("遛狗");
    expect(wrapper.find(".composer__submit").attributes("disabled")).toBeUndefined();
  });
});

describe("勾选与批量操作", () => {
  it("勾上一条：计数变化，样式带上 is-done", async () => {
    const wrapper = setup();
    const row = rowByText(wrapper, "预约牙医");
    await row.find(".item__check").setValue(true);

    expect(row.classes()).toContain("is-done");
    expect(wrapper.find(".header__sub").text()).toBe("共 6 条 · 未完成 3 · 已完成 3");
  });

  it("「全部完成」把剩下的都勾上，按钮随后变成「全部取消」", async () => {
    const wrapper = setup();
    await wrapper.find(".toolbar__bulk .toolbar__btn").trigger("click");
    await nextTick();

    expect(wrapper.find(".header__sub").text()).toBe("共 6 条 · 未完成 0 · 已完成 6");
    expect(wrapper.find(".toolbar__bulk .toolbar__btn").text()).toBe("全部取消");
  });

  it("清除已完成：删掉 2 条，剩 4 条", async () => {
    const wrapper = setup();
    await wrapper.findAll(".toolbar__bulk .toolbar__btn")[1]!.trigger("click");
    await nextTick();

    expect(rows(wrapper)).toHaveLength(4);
    expect(texts(wrapper)).not.toContain("把周报发给团队");
  });
});

describe("筛选与搜索", () => {
  it("切到「未完成」只剩未完成的，再切回来恢复", async () => {
    const wrapper = setup();
    await filterButton(wrapper, "未完成").trigger("click");
    expect(rows(wrapper)).toHaveLength(4);

    await filterButton(wrapper, "全部").trigger("click");
    expect(rows(wrapper)).toHaveLength(6);
  });

  it("搜索之后显示条数提示，清空恢复", async () => {
    const wrapper = setup();
    await wrapper.find(".toolbar__query").setValue("牙医");
    expect(rows(wrapper)).toHaveLength(1);
    expect(wrapper.find(".toolbar__hint").text()).toContain("6 条里显示 1 条");

    await wrapper.find(".toolbar__search .toolbar__btn").trigger("click");
    expect(rows(wrapper)).toHaveLength(6);
  });

  it("搜不到时给出空状态文案", async () => {
    const wrapper = setup();
    await wrapper.find(".toolbar__query").setValue("根本不存在的东西");
    expect(rows(wrapper)).toHaveLength(0);
    expect(wrapper.find(".list__empty").text()).toBe("没有符合当前筛选的待办。");
  });
});

describe("内联编辑", () => {
  it("双击进入编辑，回车保存", async () => {
    const wrapper = setup();
    const row = rowByText(wrapper, "预约牙医");
    await row.find(".item__text").trigger("dblclick");
    await nextTick();

    const input = row.find(".item__edit");
    expect((input.element as HTMLInputElement).value).toBe("预约牙医");

    await input.setValue("预约牙医（改到下周三）");
    await input.trigger("keydown.enter");
    await nextTick();

    expect(texts(wrapper)).toContain("预约牙医（改到下周三）");
  });

  it("Esc 取消，原文案不变", async () => {
    const wrapper = setup();
    const row = rowByText(wrapper, "预约牙医");
    await row.find(".item__text").trigger("dblclick");
    await nextTick();

    await row.find(".item__edit").setValue("乱改的");
    await row.find(".item__edit").trigger("keydown.esc");
    await nextTick();

    expect(texts(wrapper)).toContain("预约牙医");
    expect(texts(wrapper)).not.toContain("乱改的");
  });
});

describe("优先级与删除", () => {
  it("下拉改优先级，行上的颜色类跟着变", async () => {
    const wrapper = setup();
    const row = rowByText(wrapper, "给猫买猫粮");
    expect(row.classes()).toContain("item--low");

    await row.find(".item__priority").setValue("high");
    expect(row.classes()).toContain("item--high");
  });

  it("删除一条", async () => {
    const wrapper = setup();
    const row = rowByText(wrapper, "给猫买猫粮");
    await row.findAll(".item__btn").at(-1)!.trigger("click");
    await nextTick();

    expect(rows(wrapper)).toHaveLength(5);
    expect(texts(wrapper)).not.toContain("给猫买猫粮");
  });
});
