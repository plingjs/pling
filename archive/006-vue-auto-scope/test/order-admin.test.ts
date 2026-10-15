import { mount } from "@vue/test-utils";
import { defineComponent, h, resolveDirective, withDirectives } from "vue";
import { describe, expect, it } from "vitest";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { createPolicy } from "../src/core/policy";
import { createRuntime } from "../src/core/runtime";
import { createPageelf } from "../src/tool/directive";

function setup() {
  const pageelf = createPageelf(undefined, { onWarn: () => {} });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });
  const runtime = createRuntime({
    registry: pageelf.registry,
    policy: createPolicy(async (request) => request.kind !== "danger"),
    llm: async () => ({ content: "" }),
  });
  return { pageelf, wrapper, runtime };
}

const rowCount = (wrapper: ReturnType<typeof setup>["wrapper"]): number => wrapper.findAll("tbody tr").length;

describe("没有 IntersectionObserver 的环境", () => {
  it("退化为「全部可见」，不会误藏动作（fail-open on visibility, fail-closed on declaration）", () => {
    const { pageelf, wrapper } = setup();
    const snapshot = pageelf.registry.snapshot();

    expect(rowCount(wrapper)).toBe(42);
    expect(snapshot.actions.filter((a) => a.id.startsWith("approve@"))).toHaveLength(42);
    expect(snapshot.scopes.find((s) => s.id === "orders")).toMatchObject({ total: 84, visible: 84, hasMore: false });

    wrapper.unmount();
  });
});

describe("风险一：自定义组件的保真度", () => {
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

describe("风险二：输入不是一次 type 就完事", () => {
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

describe("低保真度在注册期就出声（不再等模型点了才发现）", () => {
  it("自定义组件根元素 + 没给 run → 注册时就告警，并给出两种修法", () => {
    const warnings: string[] = [];
    const pageelf = createPageelf(undefined, { onWarn: (message) => warnings.push(message) });
    const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

    const message = warnings.find((w) => w.includes("toggle_sort"));
    expect(message).toBeDefined();
    expect(message).toContain("run");
    expect(message).toContain("原生元素");

    // 给了 run 的（注入）和原生元素（DOM 模拟可靠）都不该告警
    expect(warnings.some((w) => w.includes('set_status"'))).toBe(false);
    expect(warnings.some((w) => w.includes('search_submit"'))).toBe(false);
    wrapper.unmount();
  });

  it("显式声明 fidelity: 'low' 时不告警——那是开发者的主动选择", () => {
    const warnings: string[] = [];
    const pageelf = createPageelf(undefined, { onWarn: (message) => warnings.push(message) });
    const Component = defineComponent({
      render() {
        const tool = resolveDirective("tool")!;
        return withDirectives(h("span", "x"), [
          [tool, { id: "declared_low", desc: "显式低保证", fidelity: "low" }],
        ]);
      },
    });
    const wrapper = mount(Component, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });
    expect(warnings).toEqual([]);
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
