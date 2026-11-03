import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPling } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * 「挂一个 v-tool」这一层：元素声明出来的动作，和用户自己点那个按钮**是同一件事**。
 *
 * 这里不涉及模型 —— 直接调 `registry.get(id).run(...)`，看业务 DOM 怎么变。
 * 模型那一侧的验证在 agent-flow.test.ts。
 */
function setup() {
  const warnings: string[] = [];
  // `derive: true`：这一版把「保存 / 取消 / 编辑 / 删除 / 重置」五个按钮的 v-tool 删掉了，
  // 它们由 L1 自动派生补上 —— 所以测试也得按同样的接线来。
  const pi = createPling(undefined, { ui: { locale: "zh-CN" }, derive: true, onWarn: (message) => warnings.push(message) });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pi.plugin] } });

  return {
    pi,
    wrapper,
    warnings,
    ids: () => pi.registry.snapshot().actions.map((action) => action.id),
    kindOf: (id: string) => pi.registry.snapshot().actions.find((action) => action.id === id)?.kind,
    descOf: (id: string) => pi.registry.snapshot().actions.find((action) => action.id === id)?.description,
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

describe("声明出来的动作清单", () => {
  it("页面可操作的部件都在清单里，id 就是开发者在 v-tool 里写的那个", () => {
    const { ids } = setup();
    expect(ids()).toEqual(
      expect.arrayContaining([
        "composer_text",
        "composer_priority",
        "search_query",
        "filter_all",
        "filter_active",
        "filter_completed",
        "toggle_all",
        "clear_completed",
        // 020：这个按钮的 v-tool 被删了，「重置为初始数据」由 L1 派生 → id 取文案里的动词
        "reset",
        "toggle@t4",
        "priority@t4",
        "edit@t4",
        "start_edit@t4",
        "remove@t4",
        "reorder",
      ]),
    );
  });

  it("排序是**一条**带参数的动作（不是每行一个上移/下移）：参数说明与必填都进快照", () => {
    const { pi } = setup();
    const action = pi.registry.snapshot().actions.find((item) => item.id === "reorder")!;

    expect(action.primitive).toBe("click");
    expect(action.kind).toBe("write"); // 改数据但不破坏：默认策略下不会打断用户
    expect(action.params).toEqual({
      type: "object",
      properties: {
        item: { type: "string", description: "哪一条（行数据里的 id，如 t4）" },
        position: { type: "number", description: "目标位置，从 1 开始（1 = 最前面；超出范围会夹到两头）" },
      },
      required: ["item", "position"],
    });
  });

  it("跑它：顺序真的变了（和拖拽调的是同一个 moveTo）", async () => {
    const { wrapper, run } = setup();
    expect(texts(wrapper)[3]).toBe("给猫买猫粮");

    await run("reorder", { item: "t4", position: 1 });
    expect(texts(wrapper)[0]).toBe("给猫买猫粮");

    await run("reorder", { item: "t4", position: 6 });
    expect(texts(wrapper)[5]).toBe("给猫买猫粮");
  });

  it("id 不存在时，错误信息告诉模型**现在有哪些 id**（可行动，不是一句「失败」）", async () => {
    const { wrapper, run } = setup();
    await expect(run("reorder", { item: "t404", position: 1 })).rejects.toThrow("当前是：t1 / t2 / t3 / t4 / t5 / t6");
    expect(texts(wrapper)[0]).toBe("读完《设计数据密集型应用》第 3 章");
  });

  it("声明出来的说明带着这一行的具体内容；**派生出来的只有文案本身**", () => {
    const { descOf } = setup();
    expect(descOf("toggle@t4")).toBe("把「给猫买猫粮」标记为已完成");
    // 021 把删除写回了声明（要给它 expect），说明顺带就能把「不可逆」写进去
    expect(descOf("remove@t1")).toBe("删除待办「读完《设计数据密集型应用》第 3 章」（不可逆）");
    // 还在派生的那条：说明只能是文案 + 元素类型，谁来干这件事由 id 里的行身份说清
    expect(descOf("edit@t1")).toBe('Click "编辑"');
  });

  it("危险动作带 danger 标记（闸门据此决定要不要拦）", () => {
    const { kindOf } = setup();
    expect(kindOf("remove@t1")).toBe("danger");
    expect(kindOf("clear_completed")).toBe("danger");
    // 派生也要守这条线：文案里带「重置」→ danger，确认闸门照样拦（派生不该让危险动作变静默）
    expect(kindOf("reset")).toBe("danger");
    expect(kindOf("toggle@t1")).toBe("write");
  });

  it("不可用的元素不进清单，也不兜底：输入框为空时没有「添加」", async () => {
    const { ids, run, wrapper } = setup();
    expect(ids()).not.toContain("composer_submit");

    await run("composer_text", { text: "写周报" });
    expect(ids()).toContain("composer_submit");

    await run("composer_submit");
    expect(texts(wrapper)[0]).toBe("写周报");
    // 提交后输入框又空了 → 动作再次从清单里消失
    expect(ids()).not.toContain("composer_submit");
  });

  it("只在编辑态存在的动作，平时不在清单里", async () => {
    const { ids, run } = setup();
    expect(ids()).not.toContain("save@t5");

    await run("start_edit@t5");
    expect(ids()).toEqual(expect.arrayContaining(["edit_text@t5", "save@t5", "cancel@t5"]));

    await run("save@t5");
    expect(ids()).not.toContain("save@t5");
  });

  it("原生元素上零告警（保真度都是 high，没有需要人工消歧的地方）", () => {
    const { warnings } = setup();
    expect(warnings).toEqual([]);
  });
});

describe("调用动作 = 用户点按钮", () => {
  it("勾选：行上出现 is-done，计数跟着变", async () => {
    const { run, wrapper } = setup();
    await run("toggle@t4");

    const row = wrapper.findAll("li.item").find((item) => item.text().includes("给猫买猫粮"))!;
    expect(row.classes()).toContain("is-done");
    expect(wrapper.find(".header__sub").text()).toBe("共 6 条 · 未完成 3 · 已完成 3");
  });

  it("删除：少一条", async () => {
    const { run, wrapper } = setup();
    await run("remove@t4");
    expect(texts(wrapper)).toHaveLength(5);
    expect(texts(wrapper)).not.toContain("给猫买猫粮");
  });

  it("搜索：输入关键词，列表立刻被过滤", async () => {
    const { run, wrapper } = setup();
    await run("search_query", { text: "牙医" });
    expect(texts(wrapper)).toEqual(["预约牙医"]);
  });

  it("改优先级：行上的颜色类跟着变", async () => {
    const { run, wrapper } = setup();
    await run("priority@t4", { value: "high" });
    const row = wrapper.findAll("li.item").find((item) => item.text().includes("给猫买猫粮"))!;
    expect(row.classes()).toContain("item--high");
  });
});

describe("一步业务动作 = 几个原子动作的组合", () => {
  it("新增一条：填内容 + 选优先级 + 提交（三步都是页面上的真实动作）", async () => {
    const { run, wrapper } = setup();
    await run("composer_text", { text: "周五团建" });
    await run("composer_priority", { value: "high" });
    await run("composer_submit");

    expect(texts(wrapper)[0]).toBe("周五团建");
    const row = wrapper.findAll("li.item")[0]!;
    expect(row.classes()).toContain("item--high");
  });

  it("改文本：进入编辑 + 填入新文本 + 保存（输入类动作天然是序列）", async () => {
    const { run, wrapper } = setup();
    await run("start_edit@t5");
    await run("edit_text@t5", { text: "预约牙医（改到下周三）" });
    // `save@t5` 是派生出来的（这个按钮的 v-tool 在 020 被删了）：id 一样拼回那一行
    await run("save@t5");

    expect(texts(wrapper)).toContain("预约牙医（改到下周三）");
  });

  it("两步搜索：先清关键词再输入新词（复用同一个输入框）", async () => {
    const { run, wrapper } = setup();
    await run("search_query", { text: "牙医" });
    expect(texts(wrapper)).toEqual(["预约牙医"]);

    await run("search_query", { text: "猫粮" });
    expect(texts(wrapper)).toEqual(["给猫买猫粮"]);
  });
});
