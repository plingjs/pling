import { createApp, nextTick, type App as VueApp } from "vue";
import { createPling, createPlingPage, type PlingElement, type PlingPage } from "@plingjs/vue";
import App from "../demo/App.vue";
import Inspector from "../demo/Inspector.vue";
import ShadowPanel from "../src/ShadowPanel.vue";

export interface CaseHarness {
  readonly host: HTMLElement;
  readonly page: PlingPage;
  readonly hostPling: PlingElement;
  readonly shadowPling: PlingElement;
  readonly shadowRoot: ShadowRoot;
  flush(): Promise<void>;
  destroy(): void;
}

export async function mountCase(): Promise<CaseHarness> {
  const host = document.createElement("div");
  document.body.append(host);

  const page = createPlingPage();
  const onWarn = (): void => {};
  const hostPling = createPling({ shared: page, namespace: "page", presence: false, onWarn });
  const shadowPling = createPling({ shared: page, namespace: "shadow", presence: false, onWarn });

  const app: VueApp = createApp(App);
  app.use(hostPling.plugin);
  app.mount(host);

  const shadowPanel: VueApp = createApp(ShadowPanel, { pling: shadowPling });
  shadowPanel.use(shadowPling.plugin);
  const shadowSlot = host.querySelector<HTMLElement>("#shadow-slot");
  if (!shadowSlot) throw new Error("#shadow-slot 没有渲染");
  shadowPanel.mount(shadowSlot);

  const inspector: VueApp = createApp(Inspector, { page });
  const inspectorSlot = host.querySelector<HTMLElement>("#inspector-slot");
  if (!inspectorSlot) throw new Error("#inspector-slot 没有渲染");
  inspector.mount(inspectorSlot);

  const flush = async (): Promise<void> => {
    await nextTick();
    await nextTick();
    page.scopes.refresh();
  };
  await flush();

  const shadowRoot = host.querySelector<HTMLElement>("[data-shadow-host]")?.shadowRoot;
  if (!shadowRoot) throw new Error("shadow root 没有挂载");

  return {
    host,
    page,
    hostPling,
    shadowPling,
    shadowRoot,
    flush,
    destroy() {
      inspector.unmount();
      shadowPanel.unmount();
      app.unmount();
      shadowPling.destroy();
      hostPling.destroy();
      page.destroy();
      host.remove();
    },
  };
}
