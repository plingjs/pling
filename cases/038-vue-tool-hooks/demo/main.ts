import { createApp } from "vue";
import App from "./App.vue";
import { createPling } from "@plingjs/vue";
import { createDemoHooks } from "./hooks";

// 应用级接线：钩子只写这一次；页面与 <AgentDock /> 都不需要知道。
const pi = createPling({
  ui: { locale: "zh-CN" },
  agent: { hooks: createDemoHooks(), config: { limits: { maxTurns: 100 } } },
});

const app = createApp(App);
app.use(pi.plugin);
app.mount("#app");
