import { createApp } from "vue";
import { createPling, createPlingPage } from "@plingjs/vue";
import App from "./App.vue";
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

const app = createApp(App, { page });
app.use(host.plugin);
app.mount("#app");

window.addEventListener("beforeunload", () => {
  app.unmount();
  host.destroy();
  page.destroy();
}, { once: true });
