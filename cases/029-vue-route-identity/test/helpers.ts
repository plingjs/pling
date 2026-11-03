import { createApp, nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { createPling, type PageOptions } from "@plingjs/vue";
import { routes } from "../src/routes";
import { resetOrders } from "../src/data/orders";
import App from "../demo/App.vue";

export async function setup(options: { initial?: string; page?: PageOptions } = {}) {
  resetOrders();
  document.title = "";
  const router = createRouter({ history: createMemoryHistory(), routes });
  await router.push(options.initial ?? "/orders");
  await router.isReady();

  const pi = createPling({ onWarn: () => {}, page: { router, ...options.page } });
  const app = createApp(App);
  app.use(router).use(pi.plugin);
  const root = document.createElement("div");
  document.body.append(root);
  app.mount(root);
  await nextTick();

  const cleanup = (): void => {
    app.unmount();
    pi.destroy();
    root.remove();
    resetOrders();
    document.title = "";
  };

  return { app, router, pi, root, cleanup };
}
