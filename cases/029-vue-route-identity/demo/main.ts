import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import { createPling } from "@plingjs/vue";
import { routes } from "../src/routes";
import App from "./App.vue";

const router = createRouter({ history: createWebHashHistory(), routes });
router.afterEach((to) => {
  const title = typeof to.meta.title === "string" ? to.meta.title : "页面";
  document.title = `${title} · Pling`;
});

// 业务侧唯一的路由接线：把 router 交给 pi，剩下由适配器自动读取。
const pi = createPling({
  page: { router },
  agent: { config: { limits: { maxTurns: 100 } } },
});

createApp(App).use(router).use(pi.plugin).mount("#app");
