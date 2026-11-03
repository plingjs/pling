import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

// 接入就这两行：建实例、装到应用上。
// 这个案例把默认确认档位设成 "kind"：write 默认要问，再由 v-tool 的 confirm: false
// 明确放行低风险、可逆的动作。这样三档策略都能在同一页里被看见。
// 模型配置仍可从 .env.local 读（VITE_AGENT_*）；demo 默认用不联网的脚本模型。
const pi = createPling({
  ui: { locale: "zh-CN" },
  agent: { config: { defaultApproval: "kind", limits: { maxTurns: 100 } } },
});

createApp(App).use(pi.plugin).mount("#app");
