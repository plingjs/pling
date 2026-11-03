import { describe, expect, it, vi } from "vitest";
import { setup } from "./helpers";

describe("页面身份：Vue Router 零配置", () => {
  it("createPling() 不传 page，挂载时自动探测 $router", async () => {
    const { pi, cleanup } = await setup({ initial: "/orders?tab=activity&token=secret" });
    try {
      // name / title 只能来自 router；location 与 document.title 给不出这两个字段。
      expect(pi.registry.snapshot().page).toEqual({
        path: "/orders",
        title: "订单列表",
        name: "orders",
      });
    } finally {
      cleanup();
    }
  });

  it("详情页的 params 自动进入；返回列表后跟着恢复", async () => {
    const { router, pi, cleanup } = await setup({ initial: "/orders" });
    try {
      await router.push({ name: "order-detail", params: { id: "SO-1002" } });
      await vi.waitFor(() => {
        expect(pi.registry.snapshot().page).toEqual({
          path: "/orders/SO-1002",
          title: "订单详情",
          name: "order-detail",
          params: { id: "SO-1002" },
        });
      });

      await router.push({ name: "orders" });
      await vi.waitFor(() => {
        expect(pi.registry.snapshot().page).toMatchObject({ path: "/orders", name: "orders" });
      });
    } finally {
      cleanup();
    }
  });

  it("query 默认不暴露；只读白名单里的 key", async () => {
    const { pi, cleanup } = await setup({
      initial: "/orders?tab=activity&token=secret",
      page: { queryKeys: ["tab"] },
    });
    try {
      expect(pi.registry.snapshot().page?.query).toEqual({ tab: "activity" });
      expect(JSON.stringify(pi.registry.snapshot().page)).not.toContain("secret");
    } finally {
      cleanup();
    }
  });

  it("先装 Pling、后装 router，挂载时同样能探测到", async () => {
    const { pi, cleanup } = await setup({ initial: "/orders", plingFirst: true });
    try {
      expect(pi.registry.snapshot().page).toMatchObject({
        path: "/orders",
        name: "orders",
        title: "订单列表",
      });
    } finally {
      cleanup();
    }
  });

  it("page: false 仍然可以显式关闭", async () => {
    const { pi, cleanup } = await setup({ initial: "/orders", page: false });
    try {
      expect(pi.registry.snapshot().page).toBeUndefined();
    } finally {
      cleanup();
    }
  });
});
