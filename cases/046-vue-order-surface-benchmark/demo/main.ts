import { createApp } from "vue";
import App from "./App.vue";
import { createPling } from "@plingjs/vue";

const pi = createPling({
  ui: { locale: "zh-CN" },
  agent: { config: { defaultApproval: "kind", limits: { maxTurns: 100 } } },
});

const app = createApp(App);
app.use(pi.plugin);
app.mount("#app");
