import { createApp } from "vue";
import { createPling, createPlingPage } from "@plingjs/vue";
import Inspector from "./Inspector.vue";
import ReviewIsland from "../src/ReviewIsland.vue";
import "./styles.css";

const page = createPlingPage();
const onWarn = (message: string): void => console.warn(message);
const left = createPling({
  shared: page,
  namespace: "left",
  presence: false,
  onWarn,
  agent: { config: { limits: { maxTurns: 100 } } },
});
const right = createPling({
  shared: page,
  namespace: "right",
  presence: false,
  onWarn,
  agent: { config: { limits: { maxTurns: 100 } } },
});

const leftApp = createApp(ReviewIsland, {
  title: "合规复核",
  hint: "业务代码只写局部 required / focus；实际身份由 left 命名空间补全。",
  tone: "left",
});
leftApp.use(left.plugin);
leftApp.mount("#left-root");

const rightApp = createApp(ReviewIsland, {
  title: "财务复核",
  hint: "同一个组件、同一组局部 id，在右边自动落成另一套完整身份。",
  tone: "right",
});
rightApp.use(right.plugin);
rightApp.mount("#right-root");

const inspectorApp = createApp(Inspector, { page });
inspectorApp.mount("#inspector-root");

const dispose = (): void => {
  inspectorApp.unmount();
  rightApp.unmount();
  leftApp.unmount();
  right.destroy();
  left.destroy();
  page.destroy();
};

window.addEventListener("beforeunload", dispose, { once: true });
