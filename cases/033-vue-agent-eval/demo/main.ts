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

// 业务页面保持 030 的形态：router 只经 app.use(router) 注册，pi 零配置接入。
// 评测跑的是同一份页面：动作是否调用对、业务数据与路由是否真的到位。
const pi = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });

createApp(App).use(router).use(pi.plugin).mount("#app");
