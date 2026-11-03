import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPling } from "@plingjs/vue";
import TodoPinia from "../src/components/TodoPinia.vue";
import TodoVuex from "../src/components/TodoVuex.vue";

const INITIAL = {
  query: "",
  filter: "all",
  counts: { total: 6, active: 4, completed: 2 },
  allDone: false,
  isFiltered: false,
};

function setup(kind: "pinia" | "vuex") {
  const pi = createPling(undefined, { onWarn: () => {} });
  const plugins = kind === "pinia" ? [createPinia(), pi.plugin] : [pi.plugin];
  const wrapper = mount(kind === "pinia" ? TodoPinia : TodoVuex, {
    attachTo: document.body,
    global: { plugins },
  });
  return { pi, wrapper };
}

describe.each(["pinia", "vuex"] as const)("useAgentStoreState · %s", (kind) => {
  it("初始视图只有显式挑出的 5 个值，不含整个 store", () => {
    const { pi } = setup(kind);
    const state = pi.registry.snapshot().state.todo as Record<string, unknown>;

    expect(state).toEqual(INITIAL);
    expect(Object.keys(state).sort()).toEqual(["allDone", "counts", "filter", "isFiltered", "query"]);
    expect(state).not.toHaveProperty("items");
  });

  it("筛选 / 搜索之后，下一份快照立刻是新值", async () => {
    const { pi, wrapper } = setup(kind);

    await wrapper.findAll(".toolbar__filter").find((button) => button.text().startsWith("未完成"))!.trigger("click");
    await nextTick();
    expect(pi.registry.snapshot().state.todo).toMatchObject({ filter: "active", isFiltered: true });

    await wrapper.find(".toolbar__query").setValue("猫");
    await nextTick();
    expect(pi.registry.snapshot().state.todo).toMatchObject({ query: "猫", isFiltered: true });
  });

  it("写操作走 store 本身：新增一条后计数与 v-record 都同步", async () => {
    const { pi, wrapper } = setup(kind);

    await wrapper.find(".composer__input").setValue("周五团建");
    await wrapper.find(".composer").trigger("submit");
    await nextTick();

    expect(wrapper.findAll("li.item")).toHaveLength(7);
    expect(pi.registry.snapshot().state.todo).toMatchObject({
      counts: { total: 7, active: 5, completed: 2 },
    });
    expect(pi.registry.snapshot().records.some((record) => record.fields.内容 === "周五团建")).toBe(true);
  });

  it("组件卸载后状态注销", () => {
    const { pi, wrapper } = setup(kind);
    expect(pi.registry.snapshot().state.todo).toEqual(INITIAL);
    wrapper.unmount();
    expect(pi.registry.snapshot().state).toEqual({});
  });
});
