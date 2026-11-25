import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import App from "../demo/App.vue";

const wrappers: Array<ReturnType<typeof mount>> = [];
const storageKey = "pling:bingcao-admin:workspace:v1";
const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

afterEach(() => {
  while (wrappers.length) wrappers.pop()?.unmount();
  localStorage.removeItem(storageKey);
});

describe("Bingcao baseline workspace", () => {
  it("creates a course through the normal page form and persists it for the integrated version", async () => {
    const wrapper = mount(App, { attachTo: document.body, props: { integrated: false } });
    wrappers.push(wrapper);
    await wait(260);
    await flushPromises();

    await wrapper.get(".bc-form--course input").setValue("孕妇瑜伽体验课");
    await wrapper.get(".bc-form--course").trigger("submit");
    await wait(520);
    await flushPromises();

    expect(wrapper.find(".bc-alert").exists()).toBe(false);
    expect(wrapper.find(".bc-table tbody").text()).toContain("孕妇瑜伽体验课");
    const persisted = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as { courses?: Array<{ name: string }> };
    expect(persisted.courses?.some((course) => course.name === "孕妇瑜伽体验课")).toBe(true);
  });
});
