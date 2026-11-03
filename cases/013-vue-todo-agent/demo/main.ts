import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

// 接入就这两行：建一个 pi 实例、装到应用上。
// 之后每个写了 v-tool 的元素自动登记成 agent 能调用的动作，不需要别的接线。
const pi = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });

createApp(App).use(pi.plugin).mount("#app");
