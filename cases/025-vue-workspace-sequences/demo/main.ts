import { createApp } from "vue";
import App from "./App.vue";
import { createPling } from "@plingjs/vue";

/**
 * 业务页面只有这一个标签接完：
 *
 *   app.use(createPling().plugin)
 *
 * 会话、事件流、确认队列、「最近操作」都在 `<AgentDock />` 里。
 * 这个案例没有 `v-record` / `useAgentState`：S6b-2 要证的是「操作序列」，
 * 不是「读数据」；模型靠动态选项知道工单有哪些。
 */
const pi = createPling({
  ui: { locale: "zh-CN" },
  agent: { config: { limits: { maxTurns: 100 } } },
});

const app = createApp(App);
app.use(pi.plugin);
app.mount("#app");
