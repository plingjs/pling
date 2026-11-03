import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPling } from "@plingjs/vue";
import App from "../demo/App.vue";

/**
 * 切换的是同一个 `todo` key：旧组件必须先注销，新组件才能注册。
 * 这条测试直接挂真实 demo，防止 `v-if` / `v-else` 的生命周期变化时冒出
 * `DUPLICATE_STATE_KEY`，也防止快照里同时出现两组 `todo`。
 */
describe("demo：Pinia / Vuex 切换", () => {
  it("切换后只有一组 todo，说明随之更新", async () => {
    const pi = createPling(undefined, { onWarn: () => {} });
    const wrapper = mount(App, {
      attachTo: document.body,
      global: { plugins: [createPinia(), pi.plugin] },
    });

    try {
      expect(Object.keys(pi.registry.snapshot().state)).toEqual(["todo"]);
      expect(pi.registry.snapshot().stateViews).toMatchObject([
        { key: "todo", description: "Todo（Pinia）：当前搜索词、筛选、计数与是否整体完成" },
      ]);

      await wrapper.findAll(".store-switch button").find((button) => button.text() === "Vuex")!.trigger("click");
      await nextTick();

      const snapshot = pi.registry.snapshot();
      expect(Object.keys(snapshot.state)).toEqual(["todo"]);
      expect(snapshot.stateViews).toHaveLength(1);
      expect(snapshot.stateViews[0]).toMatchObject({
        key: "todo",
        description: "Todo（Vuex）：当前搜索词、筛选、计数与是否整体完成",
      });
      expect(snapshot.state.todo).toMatchObject({ filter: "all", query: "", counts: { total: 6 } });
    } finally {
      wrapper.unmount();
    }
  });
});
