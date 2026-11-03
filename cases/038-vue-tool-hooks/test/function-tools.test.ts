import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createExecutor, createPolicy } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { activity } from "../src/data/activity";

/**
 * 函数级工具（S15）在**业务组件里**的样子。
 *
 * 三个工具都没有对应的 DOM 元素 —— 它们不是「某一行上的按钮」，而是「一整套操作」。
 * 这里断言的是：它们照样进动作清单、照样走参数 / 权限 / 回执管线，
 * 而且人工对照按钮调用的是**同一份**业务函数。
 */

const allowAll = createPolicy(async () => true);

function setup() {
  activity.splice(0, activity.length);
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, onWarn: () => {} });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const executor = createExecutor({ registry: pi.registry, policy: allowAll });
  return { pi, wrapper, executor };
}

const pendingCount = (wrapper: ReturnType<typeof setup>["wrapper"]): number =>
  wrapper.findAll("tbody tr").filter((row) => row.findAll("td")[3]!.text() === "待审批").length;

describe("注册：没有按钮的活儿也在动作清单里", () => {
  it("三个 call 动作：无 DOM 目标、保真度 high、参数 schema 可用", () => {
    const { pi, wrapper } = setup();
    const byId = Object.fromEntries(pi.registry.snapshot().actions.map((action) => [action.id, action]));

    expect(byId.approve_all_pending).toMatchObject({ primitive: "call", kind: "write", fidelity: "high" });
    expect(byId.export_orders_csv).toMatchObject({ primitive: "call", kind: "read", fidelity: "high" });
    expect(byId.sync_crm).toMatchObject({ primitive: "call", kind: "write", fidelity: "high" });

    expect(byId.export_orders_csv!.params).toMatchObject({
      type: "object",
      properties: { format: { enum: ["csv", "json"] } },
    });

    wrapper.unmount();
  });

  it("组件卸载 → 三个工具一起注销（不会留下幽灵动作）", () => {
    const { pi, wrapper } = setup();
    expect(pi.registry.get("approve_all_pending")).toBeTruthy();
    expect(pi.registry.get("export_orders_csv")).toBeTruthy();
    expect(pi.registry.get("sync_crm")).toBeTruthy();

    wrapper.unmount();
    expect(pi.registry.get("approve_all_pending")).toBeUndefined();
    expect(pi.registry.get("export_orders_csv")).toBeUndefined();
    expect(pi.registry.get("sync_crm")).toBeUndefined();
  });
});

describe("执行：业务真的变了，返回值进 data", () => {
  it("批量通过：14 条待审批一次过完，回执带 approved / ids", async () => {
    const { wrapper, executor } = setup();
    expect(pendingCount(wrapper)).toBe(14);

    const out = await executor.execute("approve_all_pending", "{}");
    const result = (out as { result: { data: { approved: number; ids: string[] } } }).result;
    expect(result.data.approved).toBe(14);
    expect(result.data.ids).toHaveLength(14);
    expect(pendingCount(wrapper)).toBe(0);
    expect(activity.some((entry) => entry.id === "tool:approve_all_pending" && entry.ok)).toBe(true);

    // 再来一次：没有待审批 → 不可用，并说明原因（不是静默消失）
    const again = await executor.execute("approve_all_pending", "{}");
    expect(again).toMatchObject({
      error: { code: "ACTION_UNAVAILABLE", message: expect.stringContaining("当前没有待审批订单") },
    });

    wrapper.unmount();
  });

  it("导出：参数规整 + 返回导出了几行 / 哪个文件", async () => {
    const { wrapper, executor } = setup();

    const csv = await executor.execute("export_orders_csv", JSON.stringify({ format: "csv" }));
    expect(csv).toMatchObject({ result: { ok: true, data: { rows: 42, file: "orders.csv", format: "csv" } } });

    const json = await executor.execute("export_orders_csv", JSON.stringify({ format: "json" }));
    expect(json).toMatchObject({ result: { data: { file: "orders.json", format: "json" } } });

    // 枚举之外的值在参数校验就被拦住，不会跑到业务函数里
    const bad = await executor.execute("export_orders_csv", JSON.stringify({ format: "xlsx" }));
    expect(bad).toMatchObject({ error: { code: "INVALID_PARAMS" } });

    wrapper.unmount();
  });

  it("同步 CRM：返回同步条数，状态暴露同步更新", async () => {
    const { pi, wrapper, executor } = setup();

    const out = await executor.execute("sync_crm", "{}");
    expect(out).toMatchObject({ result: { ok: true, data: { synced: 42 } } });

    expect((pi.registry.snapshot().state.list as Record<string, unknown>).crmSynced).toBe(42);
    expect(activity.some((entry) => entry.id === "tool:sync_crm" && entry.ok)).toBe(true);

    wrapper.unmount();
  });
});

describe("人工对照：按钮和 agent 调的是同一份函数", () => {
  it("点右栏的「通过全部待审批」→ 和调用工具的效果完全一样", async () => {
    const { wrapper } = setup();
    expect(pendingCount(wrapper)).toBe(14);

    await wrapper.get(".tools-panel button").trigger("click");

    expect(pendingCount(wrapper)).toBe(0);
    expect(wrapper.get(".tools-panel button").attributes("disabled")).toBeDefined();
    expect(activity.some((entry) => entry.id === "tool:approve_all_pending" && entry.ok)).toBe(true);

    wrapper.unmount();
  });
});
