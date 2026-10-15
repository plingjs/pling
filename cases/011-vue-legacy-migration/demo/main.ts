import { createApp } from "vue";
import { createPinia } from "pinia";
import { createPageelf } from "@pageelf/vue";
import App from "./App.vue";
import { exposeOrderState } from "./expose";

const pageelf = createPageelf();
const app = createApp(App);

app.use(createPinia());
app.use(pageelf.plugin);

// ★ 迁移第 2 步：在入口处一次性把 store 的视图交给 agent（业务组件零改动）
app.runWithContext(exposeOrderState);

app.mount("#app");

// 开发期便利：控制台里 `pageelf.registry.snapshot()` 就能看到「模型此刻看到的一切」
if (import.meta.env.DEV) (window as unknown as { pageelf: unknown }).pageelf = pageelf;
