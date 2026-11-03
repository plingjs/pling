import { createApp } from "vue";
import { createPling, createPlingPage } from "@plingjs/vue";
import App from "./App.vue";
import Inspector from "./Inspector.vue";
import ShadowPanel from "../src/ShadowPanel.vue";
import "./styles.css";

const page = createPlingPage();
const onWarn = (message: string): void => console.warn(message);
const host = createPling({
  shared: page,
  namespace: "page",
  presence: false,
  onWarn,
  agent: { config: { limits: { maxTurns: 100 } } },
});
const shadow = createPling({
  shared: page,
  namespace: "shadow",
  presence: false,
  onWarn,
  agent: { config: { limits: { maxTurns: 100 } } },
});

const app = createApp(App);
app.use(host.plugin);
app.mount("#app");

const shadowPanel = createApp(ShadowPanel, { pling: shadow });
shadowPanel.use(shadow.plugin);
shadowPanel.mount("#shadow-slot");

const inspector = createApp(Inspector, { page });
inspector.mount("#inspector-slot");

window.addEventListener("beforeunload", () => {
  inspector.unmount();
  shadowPanel.unmount();
  app.unmount();
  shadow.destroy();
  host.destroy();
  page.destroy();
}, { once: true });
