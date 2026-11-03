import { createApp } from "vue";
import { createPinia } from "pinia";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

// 接入就这两行：建实例、装到应用上。
// 模型配置从 .env.local 读（VITE_AGENT_*）；想显式覆盖就传 createPling({ agent: { config } })。
const pi = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });

createApp(App).use(createPinia()).use(pi.plugin).mount("#app");
