import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { mount, type VueWrapper } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import {
  AgentDock as ReactAgentDock,
  PlingProvider,
  createPling as createReactPling,
} from "@plingjs/react";
import type { PlingTheme, PlingUiOptions } from "@plingjs/ui";
import { createPling as createVanillaPling } from "@plingjs/vanilla";
import { AgentDock as VueAgentDock, createPling as createVuePling } from "@plingjs/vue";

type AdapterName = "vue" | "react" | "vanilla";

interface UiHandle {
  readonly locale: string;
  readonly resolvedTheme: "light" | "dark";
  t(key: string): string;
  setLocale(locale: string): void;
  setTheme(theme: PlingTheme): void;
}

interface AdapterHarness {
  readonly name: AdapterName;
  readonly host: HTMLElement;
  readonly ui: UiHandle;
  find(selector: string): HTMLElement;
  send(text: string): Promise<void>;
  setLocale(locale: string): Promise<void>;
  setTheme(theme: PlingTheme): Promise<void>;
  destroy(): Promise<void>;
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length) await cleanups.pop()?.();
  document.body.replaceChildren();
});

function required(host: HTMLElement, selector: string): HTMLElement {
  const found = host.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`missing element: ${selector}`);
  return found;
}

function fillInput(input: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const prototype = input instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  setter?.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function baseOptions(ui: PlingUiOptions | undefined, open: boolean) {
  return { presence: false as const, onWarn: () => {}, ui, open };
}

async function mountReact(ui: PlingUiOptions | undefined, open: boolean): Promise<AdapterHarness> {
  const host = document.createElement("div");
  document.body.append(host);
  const options = baseOptions(ui, open);
  const pling = createReactPling({ presence: options.presence, onWarn: options.onWarn, ui: options.ui });
  const root: Root = createRoot(host);
  await act(async () => {
    root.render(
      createElement(
        PlingProvider,
        { pling },
        createElement(ReactAgentDock, { defaultOpen: open }),
      ),
    );
  });

  return {
    name: "react",
    host,
    ui: pling.ui,
    find: (selector) => required(host, selector),
    async send(text) {
      await act(async () => {
        const input = required(
          host,
          ".pling-chat__composer textarea, .pling-chat__composer input",
        ) as HTMLInputElement | HTMLTextAreaElement;
        fillInput(input, text);
        required(host, ".pling-chat__composer").dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
      });
    },
    async setLocale(locale) {
      await act(async () => pling.ui.setLocale(locale));
    },
    async setTheme(theme) {
      await act(async () => pling.ui.setTheme(theme));
    },
    async destroy() {
      await act(async () => root.unmount());
      pling.destroy();
      host.remove();
    },
  };
}

async function mountVue(ui: PlingUiOptions | undefined, open: boolean): Promise<AdapterHarness> {
  const host = document.createElement("div");
  document.body.append(host);
  const options = baseOptions(ui, open);
  const pling = createVuePling({ presence: options.presence, onWarn: options.onWarn, ui: options.ui });
  const wrapper: VueWrapper = mount(VueAgentDock, {
    attachTo: host,
    props: { defaultOpen: open },
    global: { plugins: [pling.plugin] },
  });
  await nextTick();

  return {
    name: "vue",
    host,
    ui: pling.ui,
    find: (selector) => required(host, selector),
    async send(text) {
      const input = required(
        host,
        ".pling-chat__composer textarea, .pling-chat__composer input",
      ) as HTMLInputElement | HTMLTextAreaElement;
      fillInput(input, text);
      required(host, ".composer").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await nextTick();
      await nextTick();
    },
    async setLocale(locale) {
      pling.ui.setLocale(locale);
      await nextTick();
    },
    async setTheme(theme) {
      pling.ui.setTheme(theme);
      await nextTick();
    },
    async destroy() {
      wrapper.unmount();
      pling.destroy();
      host.remove();
    },
  };
}

async function mountVanilla(ui: PlingUiOptions | undefined, open: boolean): Promise<AdapterHarness> {
  const host = document.createElement("div");
  document.body.append(host);
  const options = baseOptions(ui, open);
  const pling = createVanillaPling({ presence: options.presence, onWarn: options.onWarn, ui: options.ui });
  const dock = pling.dock({ defaultOpen: open });
  host.append(dock.element);

  return {
    name: "vanilla",
    host,
    ui: pling.ui,
    find: (selector) => required(host, selector),
    async send(text) {
      const input = required(
        host,
        ".pling-chat__composer textarea, .pling-chat__composer input",
      ) as HTMLInputElement | HTMLTextAreaElement;
      fillInput(input, text);
      required(host, ".pling-chat__composer").dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    },
    async setLocale(locale) {
      pling.ui.setLocale(locale);
    },
    async setTheme(theme) {
      pling.ui.setTheme(theme);
    },
    async destroy() {
      dock.destroy();
      pling.destroy();
      host.remove();
    },
  };
}

async function mountAll(ui?: PlingUiOptions, open = true): Promise<AdapterHarness[]> {
  const adapters = [
    await mountVue(ui, open),
    await mountReact(ui, open),
    await mountVanilla(ui, open),
  ];
  cleanups.push(async () => {
    for (const adapter of [...adapters].reverse()) await adapter.destroy();
  });
  return adapters;
}

const LAUNCHER = ".dock__launcher, .pling-dock__launcher";

describe("074 · Vue / React / Vanilla UI contract", () => {
  it("defaults to the same English copy and switches locale in place", async () => {
    const adapters = await mountAll();

    for (const adapter of adapters) {
      expect(adapter.ui.locale, adapter.name).toBe("en-US");
      expect(adapter.find(LAUNCHER).textContent, adapter.name).toContain("Close assistant");
      expect(adapter.ui.t("dock.tab.activity"), adapter.name).toBe("Activity");
    }

    for (const adapter of adapters) {
      await adapter.setLocale("zh-CN");
      expect(adapter.ui.locale, adapter.name).toBe("zh-CN");
      expect(adapter.find(LAUNCHER).textContent, adapter.name).toContain("收起助手");
      expect(adapter.ui.t("dock.tab.activity"), adapter.name).toBe("运行");
      expect(adapter.find(".dock__tabs, .pling-dock__tabs").textContent, adapter.name).toContain("运行");
    }

    for (const adapter of adapters) {
      await adapter.setLocale("en-US");
      expect(adapter.find(LAUNCHER).textContent, adapter.name).toContain("Close assistant");
    }
  });

  it("maps the same theme tokens and class hooks onto each adapter surface", async () => {
    const adapters = await mountAll({
      theme: { mode: "light", tokens: { colorPrimary: "#123456" } },
      classNames: {
        dock: "contract-dock",
        panel: "contract-panel",
        launcher: "contract-launcher",
        chat: "contract-chat",
      },
    });

    for (const adapter of adapters) {
      const root = adapter.find(".dock, .pling-dock");
      expect(root.classList.contains("contract-dock"), adapter.name).toBe(true);
      expect(root.style.getPropertyValue("--pling-color-primary"), adapter.name).toBe("#123456");
      expect(adapter.find(".contract-launcher"), adapter.name).toBeTruthy();
      expect(adapter.find(".contract-panel"), adapter.name).toBeTruthy();
      expect(adapter.find(".contract-chat"), adapter.name).toBeTruthy();
      expect(adapter.find(".pling-dock__nav"), adapter.name).toBeTruthy();
      expect(adapter.find(".pling-chat__composer-box"), adapter.name).toBeTruthy();
      expect(adapter.find(".pling-chat__send"), adapter.name).toBeTruthy();
      expect(adapter.find(".pling-chat__transcript"), adapter.name).toBeTruthy();
    }

    for (const adapter of adapters) {
      await adapter.setTheme({ mode: "dark", tokens: { colorPrimary: "#abcdef" } });
      const root = adapter.find(".dock, .pling-dock");
      expect(adapter.ui.resolvedTheme, adapter.name).toBe("dark");
      expect(root.style.getPropertyValue("--pling-color-bg"), adapter.name).toBe("#111216");
      expect(root.style.getPropertyValue("--pling-color-primary"), adapter.name).toBe("#abcdef");
      expect(root.classList.contains("contract-dock"), adapter.name).toBe(true);
    }
  });

  it("uses the same message overrides and English fallback everywhere", async () => {
    const adapters = await mountAll(
      {
        locale: "fr-FR",
        messages: {
          "fr-FR": {
            "dock.launcher.open": "Demander à Pling",
            "dock.tab.activity": "Activité",
          },
        },
      },
      false,
    );

    for (const adapter of adapters) {
      expect(adapter.ui.locale, adapter.name).toBe("fr-FR");
      expect(adapter.find(LAUNCHER).textContent, adapter.name).toContain("Demander à Pling");
      expect(adapter.ui.t("dock.tab.activity"), adapter.name).toBe("Activité");
      expect(adapter.ui.t("dock.clear"), adapter.name).toBe("Clear");
    }
  });

  it("localizes configuration diagnostics and runtime errors without changing codes", async () => {
    const adapters = await mountAll(undefined, true);

    for (const adapter of adapters) {
      await adapter.send("hello");

      const warn = adapter.find(".dock__warn, .pling-dock__warn");
      const error = adapter.find(".line.error, .pling-chat__line.is-error");
      expect(warn.textContent, adapter.name).toContain("Model base URL is not configured");
      expect(warn.textContent, adapter.name).toContain("VITE_AGENT_BASE_URL");
      expect(warn.textContent, adapter.name).not.toMatch(/[\u4e00-\u9fff]/);
      expect(error.textContent, adapter.name).toContain("NOT_CONFIGURED");
      expect(error.textContent, adapter.name).not.toMatch(/[\u4e00-\u9fff]/);
    }

    for (const adapter of adapters) {
      await adapter.setLocale("zh-CN");
      const warn = adapter.find(".dock__warn, .pling-dock__warn");
      const error = adapter.find(".line.error, .pling-chat__line.is-error");
      expect(warn.textContent, adapter.name).toContain("没有配置模型地址");
      expect(warn.textContent, adapter.name).toContain("VITE_AGENT_BASE_URL");
      expect(error.textContent, adapter.name).toContain("NOT_CONFIGURED");
      expect(error.textContent, adapter.name).toContain("没有配置模型地址");
    }
  });
});
