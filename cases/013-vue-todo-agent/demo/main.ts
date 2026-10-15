import { createApp } from "vue";
import { createPageelf } from "@pageelf/vue";
import App from "./App.vue";

// 接入就这两行：建一个 pageelf 实例、装到应用上。
// 之后每个写了 v-tool 的元素自动登记成 agent 能调用的动作，不需要别的接线。
const pageelf = createPageelf();

createApp(App).use(pageelf.plugin).mount("#app");
