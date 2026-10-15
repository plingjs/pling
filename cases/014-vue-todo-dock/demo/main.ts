import { createApp } from "vue";
import { createPageelf } from "@pageelf/vue";
import App from "./App.vue";

// 接入就这两行：建实例、装到应用上。
// 模型配置从 .env.local 读（VITE_AGENT_*）；想显式覆盖就传 createPageelf({ agent: { config } })。
const pageelf = createPageelf();

createApp(App).use(pageelf.plugin).mount("#app");
