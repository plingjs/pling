import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import { createPling } from "@plingjs/vue";
import { routes } from "../src/routes";
import { gatewayAgentConfig } from "./agent-config";
import App from "./App.vue";

const router = createRouter({ history: createWebHashHistory(), routes });
router.afterEach((to) => {
  const title = typeof to.meta.title === "string" ? to.meta.title : "页面";
  document.title = `${title} · Pling`;
});

const env = import.meta.env as Record<string, string | undefined>;

// 浏览器只认路径，不认密钥：真正的模型密钥在 5192 的 Node 网关里。
const pi = createPling({
  agent: { config: { ...gatewayAgentConfig(env), limits: { maxTurns: 100 } } },
});

createApp(App).use(router).use(pi.plugin).mount("#app");
