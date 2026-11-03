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

describe("076 · opt-in model settings", () => {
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
    expect(dock.style.getPropertyValue("--pling-color-bg")).toBe("#0f172a");
  });

  it("applies custom class names without a second styling system", async () => {
    const { wrapper } = setup({ ui: { classNames: { launcher: "brand-launcher" } } });
    await nextTick();

    expect(wrapper.find(".dock__launcher").classes()).toContain("brand-launcher");
  });

  it("opens model settings from Activity and starts a new conversation after saving", async () => {
    sessionStorage.clear();
    const { wrapper } = setup({ agent: { config: { baseUrl: "/llm/v1", model: "app-model", stream: false } } });
    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("Activity"))!.trigger("click");
    await wrapper.find('[data-testid="pling-model-settings-toggle"]').trigger("click");
    await nextTick();

    expect(wrapper.find('[data-testid="pling-run-actions"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="pling-model-settings"]').text()).toContain("Use your own model");
    await wrapper.find('[data-testid="pling-model-base-url"]').setValue("https://example.test/v1");
    await wrapper.find('[data-testid="pling-model-name"]').setValue("session-model");
    await wrapper.find('[data-testid="pling-model-api-key"]').setValue("sk-session");
    await wrapper.find(".model-settings__form").trigger("submit");
    await nextTick();

    expect(wrapper.find(".dock__chat").text()).toContain("Model changed to session-model");
    expect(JSON.parse(sessionStorage.getItem("pling:model-settings") ?? "{}")).toEqual({
      baseUrl: "https://example.test/v1",
      model: "session-model",
      apiKey: "sk-session",
    });
  });

  it("enables the debug inspector and shows the exposed todo state", async () => {
    const { wrapper } = setup();
    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("Activity"))!.trigger("click");
    await wrapper.find('[data-testid="pling-debug-toggle"]').trigger("click");
    await nextTick();

    const debug = wrapper.find('[data-testid="pling-debug"]');
    expect(debug.exists()).toBe(true);
    expect(debug.text()).toContain("Read-only inspector");
    expect(debug.text()).toContain("Current todo list");
    expect(debug.text()).toContain("todo");
  });

  it("keeps settings and diagnostics inside the same run surface", async () => {
    const { wrapper } = setup();
    await wrapper.find(".dock__launcher").trigger("click");
    await wrapper.findAll(".dock__tabs button").find((button) => button.text().includes("Activity"))!.trigger("click");

    await wrapper.find('[data-testid="pling-debug-toggle"]').trigger("click");
    await wrapper.find('[data-testid="pling-model-settings-toggle"]').trigger("click");
    await nextTick();

    expect(wrapper.find('[data-testid="pling-run-actions"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="pling-debug"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="pling-model-settings"]').exists()).toBe(true);
  });
});
