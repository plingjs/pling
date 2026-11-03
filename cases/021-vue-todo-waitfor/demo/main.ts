import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

// 接入就这两行：建实例、装到应用上。
// 模型配置从 .env.local 读（VITE_AGENT_*）；想显式覆盖就传 createPling({ agent: { config } })。
// `derive: true` 是这一版唯一多出来的东西 —— **L1 自动派生**：
// 框架自己从 DOM 里认出可点的原生元素（`<button>` / `<a href>` / `<input type=submit>`），
// 按文案推出 id 与说明，标上 `source: "derived"`。
// 于是 `src/components/` 里那几个按钮的 `v-tool` 可以直接删掉 —— 业务代码再也看不出
// 自己跟 agent 有什么关系（见 docs/TUTORIAL.md 的对照表）。
const pi = createPling({
  ui: { locale: "zh-CN" },
  derive: true,
  agent: { config: { limits: { maxTurns: 100 } } },
});

createApp(App).use(pi.plugin).mount("#app");
