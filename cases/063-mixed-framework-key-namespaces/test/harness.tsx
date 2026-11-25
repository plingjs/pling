import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { mount, type VueWrapper } from "@vue/test-utils";
import { nextTick } from "vue";
import {
  createExecutor,
  createPolicy,
  type ExecResult,
  type Llm,
  type LlmResult,
} from "@plingjs/core";
import type { SessionEvent } from "@plingjs/agent";
import { PlingProvider, createPling as createReactPling } from "@plingjs/react";
import {
  createPling as createVanillaPling,
  createPlingPage,
  type PlingPage,
  type VanillaDock,
} from "@plingjs/vanilla";
import { createPling as createVuePling } from "@plingjs/vue";
import { ReactTicketIsland } from "../src/ReactTicketIsland";
import VueDraftIsland from "../src/VueDraftIsland.vue";
import { mountVanillaIsland } from "../src/vanillaIsland";

export interface MixedHarness {
  readonly host: HTMLElement;
  readonly page: PlingPage;
  readonly vuePling: ReturnType<typeof createVuePling>;
  readonly reactPling: ReturnType<typeof createReactPling>;
  readonly vanillaPling: ReturnType<typeof createVanillaPling>;
  readonly vue: VueWrapper;
  readonly dock: VanillaDock | null;
  readonly events: SessionEvent[];
  execute(id: string, args?: Record<string, unknown>): Promise<ExecResult>;
  flush(): Promise<void>;
  destroy(): Promise<void>;
}

export function createScriptedLlm(results: LlmResult[]): { llm: Llm; calls: () => number } {
  let calls = 0;
  return {
    llm: async () => {
      calls += 1;
      return results.shift() ?? { content: "完成" };
    },
    calls: () => calls,
  };
}

export async function mountMixed(options: { llm?: Llm; dock?: boolean } = {}): Promise<MixedHarness> {
  const host = document.createElement("div");
  document.body.append(host);

  const vueHost = document.createElement("div");
  const reactHost = document.createElement("div");
  const vanillaHost = document.createElement("div");
  host.append(vueHost, reactHost, vanillaHost);

  const page = createPlingPage();
  const onWarn = (): void => {};
  const vuePling = createVuePling({ shared: page, namespace: "vue", presence: false, onWarn });
  const reactPling = createReactPling({ shared: page, namespace: "react", presence: false, onWarn });
  const vanillaPling = createVanillaPling({ shared: page, namespace: "vanilla", presence: false, onWarn });

  const vue = mount(VueDraftIsland, {
    attachTo: vueHost,
    global: { plugins: [vuePling.plugin] },
  });

  const reactRoot: Root = createRoot(reactHost);
  await act(async () => {
    reactRoot.render(
      <PlingProvider pling={reactPling}>
        <ReactTicketIsland />
      </PlingProvider>,
    );
  });

  const disposeVanilla = mountVanillaIsland(vanillaHost, vanillaPling);
  const events: SessionEvent[] = [];
  const dock = options.dock
    ? vanillaPling.dock({
        defaultOpen: true,
        llm: options.llm,
        gate: () => false,
        config: { baseUrl: "/llm/v1", model: "test-model" },
        onSessionEvent: (event) => events.push(event),
      })
    : null;
  if (dock) host.append(dock.element);

  const flush = async (): Promise<void> => {
    await nextTick();
    await nextTick();
    await act(async () => {
      await Promise.resolve();
    });
    page.scopes.refresh();
  };
  await flush();

  let destroyed = false;
  return {
    host,
    page,
    vuePling,
    reactPling,
    vanillaPling,
    vue,
    dock,
    events,
    async execute(id, args = {}) {
      const policy = createPolicy(async () => true);
      const result = await act(async () =>
        createExecutor({ registry: page.registry, policy, evidence: false }).execute(id, JSON.stringify(args)),
      );
      await flush();
      return result;
    },
    flush,
    async destroy() {
      if (destroyed) return;
      destroyed = true;
      dock?.destroy();
      disposeVanilla();
      await act(async () => reactRoot.unmount());
      vue.unmount();
      vuePling.destroy();
      reactPling.destroy();
      vanillaPling.destroy();
      page.destroy();
      host.remove();
    },
  };
}

export function dockInput(host: HTMLElement): HTMLInputElement | HTMLTextAreaElement {
  const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    ".pling-chat form textarea, .pling-chat form input, form textarea, form input",
  );
  if (!field) throw new Error("找不到 dock 输入框");
  return field;
}

export function dockForm(host: HTMLElement): HTMLFormElement {
  const form = host.querySelector<HTMLFormElement>(".pling-chat form, form");
  if (!form) throw new Error("找不到 dock 表单");
  return form;
}
