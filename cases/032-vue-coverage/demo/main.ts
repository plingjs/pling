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

// 业务侧只把 router 注册给 Vue；pi 不传任何页面配置。
// 适配器在 app.mount() 时自动探测 app.config.globalProperties.$router。
const pi = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });

createApp(App).use(router).use(pi.plugin).mount("#app");
