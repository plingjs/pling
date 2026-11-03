import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { createApp } from "vue";
import { PlingProvider } from "@plingjs/react";
import { ReactTicketIsland } from "../src/ReactTicketIsland";
import { mountVanillaIsland } from "../src/vanillaIsland";
import App from "./App.vue";
import { page, reactPling, vanillaPling, vuePling } from "./plings";
import "./styles.css";

const vue = createApp(App);
vue.use(vuePling.plugin);
vue.mount("#app");

const reactRoot = createRoot(document.querySelector<HTMLElement>("#react-root")!);
reactRoot.render(createElement(PlingProvider, { pling: reactPling }, createElement(ReactTicketIsland)));

const disposeVanilla = mountVanillaIsland(document.querySelector<HTMLElement>("#vanilla-root")!, vanillaPling);

const dock = vanillaPling.dock({
  title: "命名空间助手",
  quick: [
    "在 Vue 岛填写「周会结论」并保存",
    "在 React 岛填写「打印机坏了」并提交",
    "在原生 JS 岛填写「今晚维护」并发布",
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
