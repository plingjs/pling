import { createApp } from "vue";
import "@plingjs/vue/style.css";
import App from "./App.vue";
import "./style.css";

async function start(): Promise<void> {
  const integrated = new URLSearchParams(window.location.search).get("mode") !== "baseline";
  const app = createApp(App, { integrated });
  if (integrated) {
    const { createPling } = await import("@plingjs/vue");
    const pling = createPling({
      ui: { locale: "zh-CN" },
      agent: { config: { limits: { maxTurns: 100 } } },
    });
    app.use(pling.plugin);
  }
  app.mount("#app");
}

void start();
