import { mount } from "@vue/test-utils";
import { defineComponent, h, reactive, ref } from "vue";
import { describe, expect, it } from "vitest";
import { createPageelf } from "../src/directive";
import { useAgentState } from "../src/state";

function mountWith(setup: () => unknown) {
  const pageelf = createPageelf(undefined, { onWarn: () => {} });
  const Component = defineComponent({ setup: () => setup() as never, render: () => h("div") });
  const wrapper = mount(Component, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });
  return { pageelf, wrapper };
}

describe("状态暴露（useAgentState）", () => {
  it("注册即可读，且是「活的」——每次快照都重新取值", () => {
    const query = ref("foo");
    const { pageelf } = mountWith(() => {
      useAgentState("filters", () => ({ query: query.value }), { description: "当前的搜索词" });
      return {};
    });

    expect(pageelf.registry.snapshot().state).toEqual({ filters: { query: "foo" } });
    query.value = "bar";
    expect(pageelf.registry.snapshot().state).toEqual({ filters: { query: "bar" } });
  });

  it("可以直接给 ref / reactive 对象，不必包一层函数", () => {
    const count = ref(3);
    const cart = reactive({ items: 2, total: 99 });
    const { pageelf } = mountWith(() => {
      useAgentState("count", count);
      useAgentState("cart", cart);
      return {};
    });

    expect(pageelf.registry.snapshot().state).toEqual({ count: 3, cart: { items: 2, total: 99 } });
    count.value = 4;
    cart.items = 5;
    expect(pageelf.registry.snapshot().state).toEqual({ count: 4, cart: { items: 5, total: 99 } });
  });

  it("多组状态按 key 并列，说明书（description）也登记进去", () => {
    const { pageelf } = mountWith(() => {
      useAgentState("a", () => 1, "第一组");
      useAgentState("b", () => 2, { description: "第二组" });
      return {};
    });

    expect(Object.keys(pageelf.registry.snapshot().state)).toEqual(["a", "b"]);
  });

  it("组件卸载时自动注销（不会留下幽灵状态）", () => {
    const { pageelf, wrapper } = mountWith(() => {
      useAgentState("temp", () => "x");
      return {};
    });

    expect(pageelf.registry.snapshot().state).toEqual({ temp: "x" });
    wrapper.unmount();
    expect(pageelf.registry.snapshot().state).toEqual({});
  });

  it("超出上限的数组会被裁剪，并留下「还有多少」的说明", () => {
    const rows = Array.from({ length: 42 }, (_, i) => `SO-${i + 1}`);
    const { pageelf } = mountWith(() => {
      useAgentState("list", () => ({ rows }));
      return {};
    });

    const state = pageelf.registry.snapshot().state as { list: { rows: unknown[] } };
    expect(state.list.rows).toHaveLength(6);
    expect(state.list.rows[5]).toBe("…（共 42 项，此处 5 项）");
  });

  it("没有 app.use(pageelf.plugin) 时给出明确报错", () => {
    const Component = defineComponent({
      setup() {
        useAgentState("x", () => 1);
        return {};
      },
      render: () => h("div"),
    });
    expect(() => mount(Component)).toThrow(/app\.use\(pageelf\.plugin\)/);
  });
});
