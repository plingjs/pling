import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { renderPageContext } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";

function setup(): { pi: ReturnType<typeof createPling>; wrapper: ReturnType<typeof mount> } {
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

describe("026 · 区域语义：模型先看到页面，再找动作", () => {
  it("页头 / 工具栏 / 列表 / 审计区按页面顺序组成区域树", () => {
    const { pi, wrapper } = setup();
    const scopes = pi.registry.snapshot().scopes;

    expect(scopes.map((scope) => scope.id)).toEqual(["orders_admin", "filters", "orders", "activity"]);
    expect(scopes.find((scope) => scope.id === "orders_admin")).toMatchObject({
      label: "订单后台",
      role: "page",
      depth: 1,
      parent: undefined,
    });
    expect(scopes.find((scope) => scope.id === "filters")).toMatchObject({
      label: "筛选与工具栏",
      role: "toolbar",
      depth: 2,
      parent: "orders_admin",
    });
    expect(scopes.find((scope) => scope.id === "orders")).toMatchObject({
      label: "订单列表",
      role: "list",
      depth: 2,
      parent: "orders_admin",
    });

    wrapper.unmount();
  });

  it("动作标签带从外到内的区域路径；两个「确认」不再靠猜", async () => {
    const { pi, wrapper } = setup();
    const actions = pi.registry.snapshot().actions;

    expect(actions.find((action) => action.id === "search_submit")?.scopePath).toEqual([
      "订单后台",
      "筛选与工具栏",
    ]);
    expect(actions.find((action) => action.id.startsWith("edit@"))?.scopePath).toEqual([
      "订单后台",
      "订单列表",
    ]);

    const beforeDialog = renderPageContext(pi.registry.snapshot());
    expect(beforeDialog).toContain("region:订单后台 / 筛选与工具栏");

    // 打开编辑弹窗：它在 DOM 里不在页面容器内，靠显式 parent 接回页面树
    await wrapper.find("tbody tr button").trigger("click");
    await nextTick();

    const dialogAction = pi.registry.snapshot().actions.find((action) => action.id === "dialog_save");
    expect(dialogAction?.scopePath).toEqual(["订单后台", "编辑订单弹窗"]);

    const context = renderPageContext(pi.registry.snapshot());
    expect(context).toContain("## Page structure (regions)");
    expect(context).toContain('toolbar "筛选与工具栏" (filters): 搜索订单、按状态筛选');
    expect(context).toContain('dialog "编辑订单弹窗" (edit_dialog): 修改当前订单的备注');
    expect(context).toContain("region:订单后台 / 编辑订单弹窗");

    wrapper.unmount();
  });
});
