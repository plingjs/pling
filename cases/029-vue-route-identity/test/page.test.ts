import { describe, expect, it, vi } from "vitest";
import { setup } from "./helpers";

describe("页面身份（S10a）", () => {
  it("列表页 / 详情页自动进入快照；query 默认不暴露", async () => {
    const { router, pi, cleanup } = await setup({ initial: "/orders?tab=activity&token=secret" });
    try {
      expect(pi.registry.snapshot().page).toEqual({
        path: "/orders",
        title: "订单列表",
        name: "orders",
      });

      await router.push({ name: "order-detail", params: { id: "SO-1002" } });
      await vi.waitFor(() => {
        expect(pi.registry.snapshot().page).toEqual({
          path: "/orders/SO-1002",
          title: "订单详情",
          name: "order-detail",
          params: { id: "SO-1002" },
        });
      });
    } finally {
      cleanup();
    }
  });

  it("query 只看白名单；token 不会进入页面身份", async () => {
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

  it("返回列表后身份跟着回来", async () => {
    const { router, pi, cleanup } = await setup({ initial: "/orders/SO-1003" });
    try {
      expect(pi.registry.snapshot().page?.name).toBe("order-detail");
      await router.push({ name: "orders" });
      await vi.waitFor(() => {
        expect(pi.registry.snapshot().page).toMatchObject({ path: "/orders", name: "orders" });
      });
    } finally {
      cleanup();
    }
  });
});
