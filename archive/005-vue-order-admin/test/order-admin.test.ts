import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { createPolicy } from "../src/core/policy";
import { createRuntime } from "../src/core/runtime";
import { createPageelf } from "../src/tool/directive";

function setup() {
  const pageelf = createPageelf();
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });
  const runtime = createRuntime({
    registry: pageelf.registry,
    policy: createPolicy(async (request) => request.kind !== "danger"),
    llm: async () => ({ content: "" }),
  });
  return { pageelf, wrapper, runtime };
}

const rowCount = (wrapper: ReturnType<typeof setup>["wrapper"]): number =>
  wrapper.findAll("tbody tr").length;

describe("风险一：列表 action 爆炸 → 作用域裁剪", () => {
  it("42 行全部在 DOM 里，但只暴露当前窗口（10 行）的行内动作", () => {
    const { pageelf, wrapper } = setup();
    const snapshot = pageelf.registry.snapshot();

    // 行全部渲染
    expect(rowCount(wrapper)).toBe(42);

    // 但行内动作只暴露 10 行 × 2
    const rowActions = snapshot.actions.filter((a) => a.id.includes("@order:"));
    expect(rowActions).toHaveLength(20);

    // 声明可用总数远大于暴露数（被裁掉的是窗口外的行）
    expect(snapshot.total).toBeGreaterThan(snapshot.actions.length);
    expect(snapshot.total - snapshot.actions.length).toBe((42 - 10) * 2);

    wrapper.unmount();
  });

  it("移动窗口后暴露的订单随之改变", async () => {
    const { pageelf, wrapper, runtime } = setup();
    await runtime.execute("window_next", "{}");
    const ids = pageelf.registry.snapshot().actions.filter((a) => a.id.startsWith("approve@")).map((a) => a.id);
    expect(ids).toHaveLength(10);
    expect(ids).not.toContain("approve@order:SO-1001");
    wrapper.unmount();
  });
});

describe("风险二：自定义组件的保真度", () => {
  it("给了 run 的是 high，没给的是 low（自动推断）", () => {
    const { pageelf, wrapper } = setup();
    const byId = Object.fromEntries(pageelf.registry.snapshot().actions.map((a) => [a.id, a]));
    expect(byId.set_status!.fidelity).toBe("high"); // 自定义组件 + run → 注入，保证触发
    expect(byId.toggle_sort!.fidelity).toBe("low"); // 自定义组件，仅 DOM 模拟
    expect(byId.search_submit!.fidelity).toBe("high"); // 原生 button
    wrapper.unmount();
  });

  it("低保真度动作：DOM 模拟不生效，且结果带 warning", async () => {
    const { wrapper, runtime } = setup();
    const sortLabel = (): string => wrapper.get('[data-testid="sort-toggle"]').text();
    expect(sortLabel()).toContain("降序");

    const out = await runtime.execute("toggle_sort", "{}");
    expect(out).toMatchObject({ result: { ok: true, fidelity: "low" } });
    expect(sortLabel()).toContain("降序"); // 点了，但没生效
    wrapper.unmount();
  });

  it("高保真度动作（用了 run）：确实筛选成功", async () => {
    const { wrapper, runtime } = setup();
    await runtime.execute("set_status", JSON.stringify({ value: "pending" }));
    expect(rowCount(wrapper)).toBe(14); // 42 条里 status === pending 的有 14 条
    wrapper.unmount();
  });
});

describe("风险三：输入不是一次 type 就完事", () => {
  it("type 单独无效；type + press(Enter) 才真正搜索", async () => {
    const { wrapper, runtime } = setup();
    expect(rowCount(wrapper)).toBe(42);

    await runtime.execute("search_query", JSON.stringify({ text: "SO-1024" }));
    expect(rowCount(wrapper)).toBe(42); // 只是填了值，没提交

    const out = await runtime.execute("search_enter", JSON.stringify({ key: "Enter" }));
    expect(out).toEqual({ result: { ok: true } });
    expect(rowCount(wrapper)).toBe(1); // 回车后真正筛选
    wrapper.unmount();
  });

  it("click 搜索按钮是等价路径", async () => {
    const { wrapper, runtime } = setup();
    await runtime.execute("search_query", JSON.stringify({ text: "Globex" }));
    await runtime.execute("search_submit", "{}");
    expect(rowCount(wrapper)).toBeGreaterThan(0);
    expect(rowCount(wrapper)).toBeLessThan(42);
    wrapper.unmount();
  });
});

describe("安全：danger 动作走确认", () => {
  it("拒绝删除 → PERMISSION_DENIED", async () => {
    const { pageelf, wrapper, runtime } = setup();
    const target = pageelf.registry.snapshot().actions.find((a) => a.id.startsWith("remove@"));
    expect(target).toBeDefined();
    const out = await runtime.execute(target!.id, "{}");
    expect(out).toMatchObject({ error: { code: "PERMISSION_DENIED" } });
    expect(rowCount(wrapper)).toBe(42);
    wrapper.unmount();
  });
});
