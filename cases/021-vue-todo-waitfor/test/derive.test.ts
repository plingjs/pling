import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { renderPageContext } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * 021 仍然开着 L1 派生（`derive: true`），但把**三个**动作写回了声明：
 * `composer_submit` / `remove@行` / `save@行` —— 原因只有一个，要给它们一个「成功判据」（S4 的 `expect`）。
 *
 * 所以这里既守 020 的规则（派生的东西长什么样、能不能干活），
 * 也守 021 的新边界：**写回声明之后，派生的清单少了哪几条、来源怎么标**。
 */
function setup() {
  localStorage.clear();
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, derive: true, onWarn: () => {} });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return {
    pi,
    wrapper,
    derived: () => pi.derived()!.ids(),
    action: (id: string) => pi.registry.snapshot().actions.find((action) => action.id === id),
    async run(id: string, args: Record<string, unknown> = {}) {
      const binding = pi.registry.get(id);
      expect(binding, `没有这个动作：${id}`).toBeTruthy();
      const result = await binding!.run!(args);
      await nextTick();
      return result;
    },
  };
}

const texts = (wrapper: ReturnType<typeof setup>["wrapper"]) =>
  wrapper.findAll("li.item").map((row) => row.find(".item__text").text());

beforeEach(() => {
  localStorage.clear();
});

describe("L1 自动派生：这些动作现在没人声明了", () => {
  it("写回了 3 个声明之后，还剩下的派生动作：每行的「编辑」+ 底部的「重置」", () => {
    const { derived } = setup();
    expect(derived()).toEqual(["edit@t1", "edit@t2", "edit@t3", "edit@t4", "edit@t5", "edit@t6", "reset"]);
  });

  it("来源标成 derived：模型侧的清单里带「派生」标签，人看得出「这条是谁说的」", () => {
    const { pi, action } = setup();
    expect(action("edit@t4")!.source).toBe("derived");
    expect(action("toggle@t4")!.source).toBe("declared");
    // 021 的关键差别：删除写回了声明 → 它不再是「猜的」，清单里也不该带「派生」标签
    expect(action("remove@t4")!.source).toBe("declared");

    // 折叠 / 标签是 agent 层的事（注册表里仍是元素级的真相）
    const context = renderPageContext(pi.registry.snapshot());
    const lineOf = (head: string): string => context.split("\n").find((line) => line.startsWith(head))!;
    const edit = lineOf("- edit(record)");
    expect(edit).toContain("derived");
    expect(edit).toContain('Click "编辑"');
    // 声明出来的两条：没有 derived 标签
    expect(lineOf("- remove(record)")).not.toContain("derived");
    expect(lineOf("- filter_all")).not.toContain("derived");
  });

  it("派生不等于免检：文案命中「删除 / 重置」→ danger，闸门照样拦", () => {
    const { action } = setup();
    // 派生出来的「重置」：框架按文案判成 danger
    expect(action("reset")!.kind).toBe("danger");
    expect(action("reset")!.approval).toBe("ask-always");
    // 「编辑」不危险
    expect(action("edit@t4")!.kind).toBe("write");
    // 写回声明的那条删除：危险性要**自己写**（`kind: 'danger'`）——
    // 写回声明不是「升级」，是把责任接过来
    expect(action("remove@t4")!.kind).toBe("danger");
    expect(action("remove@t4")!.approval).toBe("ask-always");
  });

  it("说明：派生的只有文案本身；写回声明之后，代价 / 后果都能写进去", () => {
    const { action } = setup();
    expect(action("edit@t4")!.description).toBe('Click "编辑"');
    expect(action("toggle@t4")!.description).toBe("把「给猫买猫粮」标记为已完成");
    expect(action("remove@t4")!.description).toBe("删除待办「给猫买猫粮」（不可逆）");
  });
});

describe("L1 自动派生：调它 = 用户点那个按钮", () => {
  it("删除一条（派生）：业务真的少了一条", async () => {
    const { run, wrapper } = setup();
    await run("remove@t4");
    expect(texts(wrapper)).toHaveLength(5);
    expect(texts(wrapper)).not.toContain("给猫买猫粮");
  });

  it("编辑 → 填文本 → 保存（**三个动作全都是派生的**，谁也没写 v-tool）", async () => {
    const { run, wrapper } = setup();
    await run("edit@t5");
    await run("edit_text@t5", { text: "预约牙医（改到下周三）" });
    await run("save@t5");
    expect(texts(wrapper)).toContain("预约牙医（改到下周三）");
  });

  it("编辑后「取消」：文本保持不变（派生的 cancel@ 走的是同一个 cancelEdit）", async () => {
    const { run, wrapper } = setup();
    await run("edit@t5");
    await run("edit_text@t5", { text: "别保存我" });
    await run("cancel@t5");
    expect(texts(wrapper)).toContain("预约牙医");
    expect(texts(wrapper)).not.toContain("别保存我");
  });

  it("重置（派生）：回到初始演示数据", async () => {
    const { run, wrapper } = setup();
    await run("remove@t4");
    expect(texts(wrapper)).toHaveLength(5);
    await run("reset");
    expect(texts(wrapper)).toHaveLength(6);
  });

  it("只在编辑态才出现的两个按钮：进入编辑之后才进清单（保存是声明的，取消是派生的）", async () => {
    const { derived, run, action } = setup();
    expect(derived()).not.toContain("cancel@t5");
    expect(action("save@t5")).toBeUndefined();

    await run("eid@t5".replace("eid", "edit"));
    expect(derived()).toContain("cancel@t5");
    // 保存写回了声明（它要在服务端确认之后才算成功）
    expect(action("save@t5")!.source).toBe("declared");
  });
});

describe("L1 自动派生：一张对照表（哪些能派生、哪些还不能）", () => {
  it("输入类 / 选择类还不派生：它们是 fill / select 原语，不是「点一下」", () => {
    const { derived } = setup();
    expect(derived()).not.toContain("composer_text");
    expect(derived()).not.toContain("priority@t4");
    expect(derived()).not.toContain("toggle@t4");
  });

  it("语义动作派生不出来：`reorder` 是「把某条挪到第几位」，DOM 上看不见这句话", () => {
    const { action } = setup();
    expect(action("reorder")!.source).toBe("declared");
    expect(action("reorder")!.params.properties).toHaveProperty("position");
  });

  it("容器上的 v-tool 不牵连子树：`<ul v-tool=\"reorder\">` 里每一行的按钮照样派生", () => {
    const { derived } = setup();
    expect(derived()).toContain("edit@t4");
    expect(derived()).toContain("edit@t6");
  });
});

describe("L1 自动派生：整个演示页面（demo/App.vue）", () => {
  it("业务按钮被派生；浮窗（`data-pling-ui`）与演示控制台（`data-pling-ignore`）一个都不派生", async () => {
    const { createReplayLlm } = await import("@plingjs/agent");
    const App = (await import("../demo/App.vue")).default;
    localStorage.clear();
    const pi = createPling({
      ui: { locale: "zh-CN" },
      derive: true,
      onWarn: () => {},
      agent: { config: { baseUrl: "/llm/v1", model: "replay-model" }, llm: createReplayLlm([]) },
    });
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pi.plugin] } });

    // 业务里的派生动作在（每行的「编辑」+ 底部的「重置」）——
    // 「删除 / 保存 / 添加」这三条在 021 里写回了声明（要带 expect），所以不在这里
    expect(pi.derived()!.ids()).toEqual(expect.arrayContaining(["edit@t4", "reset"]));
    expect(pi.derived()!.ids()).not.toContain("remove@t4");

    // 演示控制台：整块 `data-pling-ignore` —— 它的「展开 / 收起」按钮不该进清单
    const console_ = wrapper.find("[data-pling-ignore]");
    expect(console_.exists()).toBe(true);
    const consoleButton = console_.find("button");
    expect(consoleButton.exists()).toBe(true);
    expect(consoleButton.element.getAttribute("data-pling-derived")).toBeNull();
    expect(pi.derived()!.ids()).not.toContain("expand");
    expect(pi.derived()!.ids()).not.toContain("collapse");

    // 浮窗（`data-pling-ui`）：它自己的按钮（清空 / 收起）也不该变成 agent 的动作
    const dock = wrapper.find("[data-pling-ui]");
    expect(dock.exists()).toBe(true);
    for (const button of dock.findAll("button")) {
      expect(button.element.getAttribute("data-pling-derived")).toBeNull();
    }

    pi.destroy();
    wrapper.unmount();
  });
});
