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

describe("075 · Pling debug inspector", () => {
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

  it("opens the read-only inspector beside Activity and shows the exact model request", async () => {
    const { wrapper } = setup({
      agent: {
        config: { baseUrl: "/llm/v1", model: "test-model" },
        gate: () => false,
        llm: async () => ({ content: "The draft was saved." }),
      },
    });
    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.find(".dock__chat .composer textarea, .dock__chat .composer input").setValue("Inspect this task");
    await wrapper.find(".dock__chat form").trigger("submit");

    const startedAt = Date.now();
    while (!wrapper.find(".dock__chat").text().includes("The draft was saved.")) {
      if (Date.now() - startedAt > 2_000) throw new Error("Timed out waiting for the model");
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("Activity"))!.trigger("click");
    await wrapper.find('[data-testid="pling-debug-toggle"]').trigger("click");
    await nextTick();

    const debug = wrapper.find('[data-testid="pling-debug"]');
    expect(debug.text()).toContain("Read-only inspector");
    expect(debug.text()).toContain("Request messages");
    expect(debug.text()).toContain("Inspect this task");
    expect(debug.text()).toContain("The draft was saved.");
  });
});
