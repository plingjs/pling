import { createApp, nextTick, type App as VueApp } from "vue";
import { createPling, createPlingPage, type PlingElement, type PlingPage } from "@plingjs/vue";
import App from "../demo/App.vue";
import FrameRoot from "../src/FrameRoot.vue";

export interface CaseHarness {
  readonly host: HTMLElement;
  readonly frame: HTMLIFrameElement;
  readonly frameBody: HTMLElement;
  readonly page: PlingPage;
  readonly hostPling: PlingElement;
  readonly framePling: PlingElement;
  flush(): Promise<void>;
  destroy(): void;
}

export async function mountCase(): Promise<CaseHarness> {
  const host = document.createElement("div");
  document.body.append(host);

  const page = createPlingPage();
  const onWarn = (): void => {};
  const hostPling = createPling({ shared: page, namespace: "page", presence: false, onWarn });

  const app: VueApp = createApp(App, { page, frameSrc: "about:blank" });
  app.use(hostPling.plugin);
  app.mount(host);

  await nextTick();
  const frame = host.querySelector<HTMLIFrameElement>("iframe");
  if (!frame) throw new Error("iframe 没有渲染");
  const frameBody = frame.contentDocument?.body;
  if (!frameBody) throw new Error(`iframe 没有可用的 contentDocument（src=${frame.src}）`);

  frameBody.innerHTML = "";
  const framePling = createPling({ shared: page, namespace: "frame", presence: false, onWarn });
  const frameApp: VueApp = createApp(FrameRoot);
  frameApp.use(framePling.plugin);
  frameApp.mount(frameBody);

  const flush = async (): Promise<void> => {
    await nextTick();
    await nextTick();
    page.scopes.refresh();
  };
  await flush();

  return {
    host,
    frame,
    frameBody,
    page,
    hostPling,
    framePling,
    flush,
    destroy() {
      frameApp.unmount();
      framePling.destroy();
      app.unmount();
      hostPling.destroy();
      page.destroy();
      host.remove();
    },
  };
}
