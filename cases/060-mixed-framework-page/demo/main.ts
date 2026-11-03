import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { createApp } from "vue";
import { PlingProvider } from "@plingjs/react";
import { ApprovalIsland } from "../src/ApprovalIsland";
import { mountVanillaIsland } from "../src/vanillaIsland";
import App from "./App.vue";
import { page, reactPling, vanillaPling, vuePling } from "./plings";
import "./styles.css";

const vue = createApp(App);
vue.use(vuePling.plugin);
vue.mount("#app");

const reactRoot = createRoot(document.querySelector<HTMLElement>("#react-root")!);
reactRoot.render(createElement(PlingProvider, { pling: reactPling }, createElement(ApprovalIsland)));

const disposeVanilla = mountVanillaIsland(document.querySelector<HTMLElement>("#vanilla-root")!, vanillaPling);

const dock = vanillaPling.dock({
  title: "混合页面助手",
  quick: [
    "新增一条 Vue 待办「写周报」",
    "批准 React 里的差旅报销",
    "发布一条通知：今晚 20:00 发布",
  ],
});

const dispose = (): void => {
  dock.destroy();
  disposeVanilla();
  reactRoot.unmount();
  vue.unmount();
  vuePling.destroy();
  reactPling.destroy();
  vanillaPling.destroy();
  page.destroy();
};

window.addEventListener("beforeunload", dispose, { once: true });
