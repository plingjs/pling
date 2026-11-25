import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import { createPling, type PlingOptions } from "@plingjs/vue";
import App from "../demo/App.vue";

const mounted: Array<{ wrapper: ReturnType<typeof mount>; pi: ReturnType<typeof createPling> }> = [];

function setup(options: PlingOptions = {}) {
  const pi = createPling({ ...options, onWarn: () => {} });
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  mounted.push({ wrapper, pi });
  return { pi, wrapper };
}

afterEach(() => {
  while (mounted.length) {
    const item = mounted.pop();
    item?.wrapper.unmount();
    item?.pi.destroy();
  }
});

describe("071 · English-first Pling UI", () => {
  it("uses English when ui.locale is omitted", async () => {
    const { pi, wrapper } = setup();
    await nextTick();

    expect(pi.ui.locale).toBe("en-US");
    expect(wrapper.find(".dock__launcher").text()).toContain("Ask Pling");
  });

  it("switches locale at runtime without remounting the page", async () => {
    const { pi, wrapper } = setup();
    await nextTick();
    expect(wrapper.find(".dock__launcher").text()).toContain("Ask Pling");

    pi.ui.setLocale("zh-CN");
    await nextTick();

    expect(pi.ui.locale).toBe("zh-CN");
    expect(wrapper.find(".dock__launcher").text()).toContain("问助手");
    // Business copy is not part of the framework catalog.
    expect(wrapper.find("#todo-title").text()).toBe("Today");
  });

  it("resolves light, dark and token overrides into CSS variables", async () => {
    const { pi, wrapper } = setup({ ui: { theme: { mode: "light", tokens: { colorPrimary: "#123456" } } } });
    await nextTick();
    const dock = wrapper.find(".dock").element as HTMLElement;

    expect(pi.ui.resolvedTheme).toBe("light");
    expect(dock.style.getPropertyValue("--pling-color-primary")).toBe("#123456");

    pi.ui.setTheme("dark");
    await nextTick();

    expect(pi.ui.resolvedTheme).toBe("dark");
    expect(dock.style.getPropertyValue("--pling-color-bg")).toBe("#111216");
  });

  it("applies custom class names without a second styling system", async () => {
    const { wrapper } = setup({ ui: { classNames: { launcher: "brand-launcher" } } });
    await nextTick();

    expect(wrapper.find(".dock__launcher").classes()).toContain("brand-launcher");
  });
});
