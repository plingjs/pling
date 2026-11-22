import { createApp } from "vue";
import "@plingjs/vue/style.css";
import App from "./App.vue";
import { localeFromSearch } from "./locale";
import "./style.css";

async function start(): Promise<void> {
  const integrated = new URLSearchParams(window.location.search).get("mode") !== "baseline";
  const locale = localeFromSearch(window.location.search);
  document.documentElement.lang = locale;
  document.title = locale === "en" ? "Icegrass Merchant Workspace · Pling Demo" : "冰草约课管理系统 · 本地案例";
  const description = document.querySelector('meta[name="description"]');
  description?.setAttribute("content", locale === "en"
    ? "A simulated merchant workspace showing student records, membership cards, bookings, and Pling-assisted workflows."
    : "冰草瑜伽商家管理后台模拟案例：基线版与 Pling 接入版共用同一组本地业务数据。");
  const app = createApp(App, { integrated, locale });
  if (integrated) {
    const { createPling } = await import("@plingjs/vue");
    const pling = createPling({
      ui: { locale: locale === "en" ? "en-US" : "zh-CN" },
      agent: {
        config: { limits: { maxTurns: 100 } },
        clock: { businessTimeZone: "Asia/Shanghai" },
      },
    });
    app.use(pling.plugin);
  } else {
    // The same template is used in the unintegrated baseline. Register a no-op
    // directive there so Vue does not warn, while keeping Pling out of that app.
    app.directive("guide-target", {});
  }
  app.mount("#app");
}

void start();
