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

describe("保真度阶梯：谁为这个绑定背书", () => {
  it("run（开发者）→ high；自动定位（框架）→ auto；原生元素 → high", () => {
    const { pageelf, wrapper } = setup();
    const byId = Object.fromEntries(pageelf.registry.snapshot().actions.map((a) => [a.id, a]));
    expect(byId.set_status!.fidelity).toBe("high"); // 自定义组件 + run → 注入，有保证
    expect(byId.toggle_sort!.fidelity).toBe("auto"); // 自定义组件 → 框架自动定位到内层 button
    expect(byId.search_submit!.fidelity).toBe("high"); // 原生 button
    wrapper.unmount();
  });

  it("★ 006 里点了没反应的 toggle_sort，这一版真的生效了（组件代码一行没改）", async () => {
    const { wrapper, runtime } = setup();
    const sortLabel = (): string => wrapper.get('[data-testid="sort-toggle"]').text();
    expect(sortLabel()).toContain("降序");

    const out = await runtime.execute("toggle_sort", "{}");
    expect(out).toEqual({ result: { ok: true, fidelity: "auto" } });
    expect(sortLabel()).toContain("升序"); // 生效了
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

describe("注册期告警：只在真的需要人工介入时才吵", () => {
  it("自动定位成功的（toggle_sort）不告警；候选不唯一的（export_report）才告警", () => {
    const warnings: string[] = [];
    const pageelf = createPageelf(undefined, { onWarn: (message) => warnings.push(message) });
    const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

    // 006 里 toggle_sort 会在这儿告警；这一版它被自动定位到内层 button，于是安静了
    expect(warnings.some((w) => w.includes("toggle_sort"))).toBe(false);
    // 对照控件：候选不唯一，必须有人来决定
    const message = warnings.find((w) => w.includes("export_report"))!;
    expect(message).toContain("2 个候选");
    // 已经用 target 消歧的那个不该再出现
    expect(warnings.some((w) => w.includes("export_report_targeted"))).toBe(false);
    wrapper.unmount();
  });

  it("对照控件：不消歧的点错/点不动，写了 target 的一点就对", async () => {
    const { pageelf, wrapper, runtime } = setup();
    const byId = Object.fromEntries(pageelf.registry.snapshot().actions.map((a) => [a.id, a]));
    expect(byId.export_report!.fidelity).toBe("low");
    expect(byId.export_report_targeted!.fidelity).toBe("high");

    const before = wrapper.findAll(".activity li").length;
    // 不消歧：作用在根 <span> 上，两个按钮都没被点到
    await runtime.execute("export_report", "{}");
    expect(wrapper.findAll(".activity li").length).toBe(before);
    // 消歧：命中 button.primary，业务动作真的发生
    await runtime.execute("export_report_targeted", "{}");
    expect(wrapper.findAll(".activity li").length).toBe(before + 1);
    expect(wrapper.get(".activity li").text()).toContain("导出报表");

    wrapper.unmount();
  });
});

describe("显式声明优先于自动推断", () => {
  it("显式声明 fidelity: 'low' 时不告警，也不自动定位——那是开发者的主动选择", () => {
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
