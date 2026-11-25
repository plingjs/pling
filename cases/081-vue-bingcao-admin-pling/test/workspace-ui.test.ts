import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import App from "../demo/App.vue";

const wrappers: Array<ReturnType<typeof mount>> = [];
const storageKey = "bingcao:admin-baseline:workspace:v1";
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
  window.localStorage.removeItem(storageKey);
});

describe("Bingcao Pling case business workspace", () => {
  it("creates a course through the normal business page and persists it locally", async () => {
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
    const persisted = JSON.parse(window.localStorage.getItem(storageKey) ?? "{}") as { courses?: Array<{ name: string }> };
    expect(persisted.courses?.some((course) => course.name === "孕妇瑜伽体验课")).toBe(true);
  });
});
