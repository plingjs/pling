import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPageelf } from "@pageelf/vue";
import TodoApp from "../src/components/TodoApp.vue";

/**
 * 「挂一个 v-tool」这一层：元素声明出来的动作，和用户自己点那个按钮**是同一件事**。
 *
 * 这里不涉及模型 —— 直接调 `registry.get(id).run(...)`，看业务 DOM 怎么变。
 * 模型那一侧的验证在 agent-flow.test.ts。
 */
function setup() {
  const warnings: string[] = [];
  const pageelf = createPageelf(undefined, { onWarn: (message) => warnings.push(message) });
  const wrapper = mount(TodoApp, { attachTo: document.body, global: { plugins: [pageelf.plugin] } });

  return {
    pageelf,
    wrapper,
    warnings,
    ids: () => pageelf.registry.snapshot().actions.map((action) => action.id),
    kindOf: (id: string) => pageelf.registry.snapshot().actions.find((action) => action.id === id)?.kind,
    descOf: (id: string) => pageelf.registry.snapshot().actions.find((action) => action.id === id)?.description,
    async run(id: string, args: Record<string, unknown> = {}) {
      const binding = pageelf.registry.get(id);
      expect(binding, `没有这个动作：${id}`).toBeTruthy();
      const result = await binding!.run(args);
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
        "reset_all",
        "toggle@t4",
        "priority@t4",
        "edit@t4",
        "start_edit@t4",
        "remove@t4",
      ]),
    );
  });

  it("每条说明都带上了这一行的具体内容（模型靠它认目标）", () => {
    const { descOf } = setup();
    expect(descOf("toggle@t4")).toBe("把「给猫买猫粮」标记为已完成");
    expect(descOf("remove@t1")).toContain("读完《设计数据密集型应用》第 3 章");
  });

  it("危险动作带 danger 标记（闸门据此决定要不要拦）", () => {
    const { kindOf } = setup();
    expect(kindOf("remove@t1")).toBe("danger");
    expect(kindOf("clear_completed")).toBe("danger");
    expect(kindOf("reset_all")).toBe("danger");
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
    expect(ids()).not.toContain("save_edit@t5");

    await run("start_edit@t5");
    expect(ids()).toEqual(expect.arrayContaining(["edit_text@t5", "save_edit@t5", "cancel_edit@t5"]));

    await run("save_edit@t5");
    expect(ids()).not.toContain("save_edit@t5");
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
    await run("save_edit@t5");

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
