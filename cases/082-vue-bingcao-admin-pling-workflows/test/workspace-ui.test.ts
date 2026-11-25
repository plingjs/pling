import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";
import IntegratedAgent from "../src/components/IntegratedAgent.vue";

const wrappers: Array<ReturnType<typeof mount>> = [];
const plingInstances: Array<ReturnType<typeof createPling>> = [];
const storageKey = "bingcao:admin-workflows:workspace:v1";
const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

beforeEach(() => {
  const values = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      get length() { return values.size; },
      clear: () => values.clear(),
      getItem: (key: string) => values.get(key) ?? null,
      key: (index: number) => [...values.keys()][index] ?? null,
      removeItem: (key: string) => values.delete(key),
      setItem: (key: string, value: string) => values.set(key, value),
    } satisfies Storage,
  });
});

afterEach(() => {
  while (wrappers.length) wrappers.pop()?.unmount();
  while (plingInstances.length) plingInstances.pop()?.destroy();
  window.localStorage.removeItem(storageKey);
});

describe("Bingcao Pling case business workspace", () => {
  it("separates the course list, create form, detail page, and edit form", async () => {
    const wrapper = mount(App, { attachTo: document.body, props: { integrated: false }, global: { directives: { "guide-target": {} } } });
    wrappers.push(wrapper);
    await wait(260);
    await flushPromises();

    expect(wrapper.find('[data-testid="course-list"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="course-editor"]').exists()).toBe(false);

    await wrapper.get('[data-testid="course-create"]').trigger("click");
    expect(wrapper.find('[data-testid="course-editor"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="course-list"]').exists()).toBe(false);
    await wrapper.get('[data-testid="course-editor"] .bc-form--course input').setValue("孕妇瑜伽体验课");
    await wrapper.get('[data-testid="course-editor"] .bc-form--course').trigger("submit");
    await wait(520);
    await flushPromises();

    expect(wrapper.find(".bc-alert").exists()).toBe(false);
    expect(wrapper.get('[data-testid="course-detail"]').text()).toContain("孕妇瑜伽体验课");
    expect(wrapper.get(".bc-course-detail-toolbar").text()).toContain("已发布");

    await wrapper.get('[data-testid="course-back"]').trigger("click");
    expect(wrapper.get('[data-testid="course-list"]').text()).toContain("孕妇瑜伽体验课");
    const newCourseRow = wrapper.findAll("tbody tr").find((row) => row.text().includes("孕妇瑜伽体验课"));
    expect(newCourseRow).toBeTruthy();
    await newCourseRow!.findAll("button")[1]!.trigger("click");
    expect(wrapper.get('[data-testid="course-editor"]').text()).toContain("课程资料");
    await wrapper.get('[data-testid="course-editor"] .bc-form--course input').setValue("孕妇瑜伽体验课（调整版）");
    await wrapper.get('[data-testid="course-editor"] .bc-form--course').trigger("submit");
    await wait(520);
    await flushPromises();
    expect(wrapper.get('[data-testid="course-detail"]').text()).toContain("孕妇瑜伽体验课（调整版）");

    const persisted = JSON.parse(window.localStorage.getItem(storageKey) ?? "{}") as { courses?: Array<{ name: string }> };
    expect(persisted.courses?.some((course) => course.name === "孕妇瑜伽体验课（调整版）")).toBe(true);
  });

  it("keeps the created course detail open when the Agent revisits the current section", async () => {
    const pling = createPling({ presence: false, ui: { locale: "zh-CN" }, onWarn: () => {} });
    plingInstances.push(pling);
    const wrapper = mount(App, { attachTo: document.body, props: { integrated: true }, global: { plugins: [pling.plugin] } });
    wrappers.push(wrapper);
    await wait(260);
    await flushPromises();

    await wrapper.get('[data-testid="course-create"]').trigger("click");
    await wrapper.get('[data-testid="course-editor"] .bc-form--course input').setValue("任务创建课程");
    await wrapper.get('[data-testid="course-editor"] .bc-form--course').trigger("submit");
    await wait(520);
    await flushPromises();
    expect(wrapper.get('[data-testid="course-detail"]').text()).toContain("任务创建课程");

    wrapper.findComponent(IntegratedAgent).vm.$emit("navigate", "courses");
    await flushPromises();
    expect(wrapper.get('[data-testid="course-detail"]').text()).toContain("任务创建课程");

    await wrapper.findAll(".bc-nav__item").find((button) => button.text().includes("课程管理"))!.trigger("click");
    expect(wrapper.find('[data-testid="course-list"]').exists()).toBe(true);
  });

  it("opens teacher creation from the list and shows the saved row after closing the dialog", async () => {
    const wrapper = mount(App, { attachTo: document.body, props: { integrated: false }, global: { directives: { "guide-target": {} } } });
    wrappers.push(wrapper);
    await wait(260);
    await flushPromises();

    await wrapper.findAll(".bc-nav__item").find((button) => button.text().includes("老师管理"))!.trigger("click");
    expect(wrapper.find(".bc-form--teacher").exists()).toBe(false);
    await wrapper.get(".bc-list-card .bc-button--primary").trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    await wrapper.get('[role="dialog"] input[type="text"], [role="dialog"] input:not([type])').setValue("孙老师");
    await wrapper.get('[role="dialog"] input[type="tel"], [role="dialog"] input[pattern]').setValue("13800138088");
    await wrapper.get('[role="dialog"] form').trigger("submit");
    await wait(520);
    await flushPromises();

    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(wrapper.find(".bc-list-card").text()).toContain("孙老师");
  });

  it("creates a card template in a dialog while keeping the card list as the main page", async () => {
    const wrapper = mount(App, { attachTo: document.body, props: { integrated: false }, global: { directives: { "guide-target": {} } } });
    wrappers.push(wrapper);
    await wait(260);
    await flushPromises();

    await wrapper.findAll(".bc-nav__item").find((button) => button.text().includes("卡片管理"))!.trigger("click");
    expect(wrapper.findAll(".bc-form--course").length).toBe(0);
    await wrapper.get(".bc-list-card .bc-button--primary").trigger("click");
    expect(wrapper.get('[role="dialog"]').text()).toContain("创建会员卡模板");
    await wrapper.get('[role="dialog"] input').setValue("春季体验卡");
    await wrapper.get('[role="dialog"] form').trigger("submit");
    await wait(520);
    await flushPromises();

    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(wrapper.find(".bc-card-template-grid").text()).toContain("春季体验卡");
  });
});
