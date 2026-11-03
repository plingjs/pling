import { createApp, nextTick, type App } from "vue";
import { createPling, createPlingPage, type PlingPage } from "@plingjs/vue";
import ReviewIsland from "../src/ReviewIsland.vue";

export interface CaseHarness {
  readonly host: HTMLElement;
  readonly page: PlingPage;
  readonly left: ReturnType<typeof createPling>;
  readonly right: ReturnType<typeof createPling>;
  flush(): Promise<void>;
  destroy(): void;
}

export async function mountCase(): Promise<CaseHarness> {
  const host = document.createElement("div");
  const leftRoot = document.createElement("div");
  const rightRoot = document.createElement("div");
  host.append(leftRoot, rightRoot);
  document.body.append(host);

  const page = createPlingPage();
  const onWarn = (): void => {};
  const left = createPling({ shared: page, namespace: "left", presence: false, onWarn });
  const right = createPling({ shared: page, namespace: "right", presence: false, onWarn });

  const leftApp: App = createApp(ReviewIsland, {
    title: "合规复核",
    hint: "左岛的局部身份由 left 补全",
    tone: "left",
  });
  leftApp.use(left.plugin);
  leftApp.mount(leftRoot);

  const rightApp: App = createApp(ReviewIsland, {
    title: "财务复核",
    hint: "右岛的局部身份由 right 补全",
    tone: "right",
  });
  rightApp.use(right.plugin);
  rightApp.mount(rightRoot);

  const flush = async (): Promise<void> => {
    await nextTick();
    await nextTick();
    page.scopes.refresh();
  };
  await flush();

  return {
    host,
    page,
    left,
    right,
    flush,
    destroy() {
      rightApp.unmount();
      leftApp.unmount();
      right.destroy();
      left.destroy();
      page.destroy();
      host.remove();
    },
  };
}
