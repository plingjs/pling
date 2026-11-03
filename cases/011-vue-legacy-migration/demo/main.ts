import { createApp } from "vue";
import { createPinia } from "pinia";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";
import { exposeOrderState } from "./expose";

const pi = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });
const app = createApp(App);

app.use(createPinia());
app.use(pi.plugin);

// ★ 迁移第 2 步：在入口处一次性把 store 的视图交给 agent（业务组件零改动）
app.runWithContext(exposeOrderState);

app.mount("#app");

// 开发期便利：控制台里 `pi.registry.snapshot()` 就能看到「模型此刻看到的一切」
if (import.meta.env.DEV) (window as unknown as { pi: unknown }).pi = pi;
