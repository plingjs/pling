import { createApp, nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { createPling, type PageOptions } from "@plingjs/vue";
import { routes } from "../src/routes";
import { resetOrders } from "../src/data/orders";
import App from "../demo/App.vue";

export async function setup(
  options: { initial?: string; page?: false | PageOptions; plingFirst?: boolean } = {},
) {
  resetOrders();
  document.title = "";
  const router = createRouter({ history: createMemoryHistory(), routes });
  await router.push(options.initial ?? "/orders");
  await router.isReady();

  // 不传 page.router：验证 router 只经 app.use(router) 注册时的自动探测。
  const pi = createPling({
    onWarn: () => {},
    ...(options.page !== undefined ? { page: options.page } : {}),
  });
  const app = createApp(App);
  if (options.plingFirst) app.use(pi.plugin).use(router);
  else app.use(router).use(pi.plugin);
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
