import { beforeEach, describe, expect, it } from "vitest";
import { createTodos, EXPORT_CODE } from "../src/composables/todos";
import type { Todo } from "../src/types";

// 状态机本身的单元测试：不挂组件，直接 `createTodos({ persist: false })`。
const initial: Todo[] = [
  { id: "t1", text: "写周报", done: false, priority: "high", createdAt: 0 },
  { id: "t2", text: "买猫粮", done: true, priority: "low", createdAt: 1 },
  { id: "t3", text: "预约牙医", done: false, priority: "normal", createdAt: 2 },
];

const make = () => createTodos({ initial, persist: false });

beforeEach(() => {
  localStorage.clear();
});

describe("新增", () => {
  it("空文本不加，且不消耗 id", () => {
    const todos = make();
    expect(todos.add("   ")).toBeNull();
    expect(todos.counts.value.total).toBe(3);

    const added = todos.add("遛狗");
    expect(added?.id).toBe("t4");
  });

  it("新条目排在最前，默认未完成，并清空输入框", () => {
    const todos = make();
    todos.draft.value = "遛狗";
    todos.add();

    expect(todos.items.value.map((todo) => todo.text)).toEqual(["遛狗", "写周报", "买猫粮", "预约牙医"]);
    expect(todos.items.value[0]!.done).toBe(false);
    expect(todos.draft.value).toBe("");
  });

  it("可以指定优先级", () => {
    const todos = make();
    todos.add("遛狗", "high");
    expect(todos.items.value[0]!.priority).toBe("high");
  });
});

describe("勾选与批量", () => {
  it("toggle 能指定终态，不会来回翻", () => {
    const todos = make();
    todos.toggle("t1", true);
    todos.toggle("t1", true);
    expect(todos.items.value.find((todo) => todo.id === "t1")!.done).toBe(true);
  });

  it("全部完成 / 全部取消看当前状态决定", () => {
    const todos = make();
    todos.toggleAll();
    expect(todos.allDone.value).toBe(true);
    expect(todos.counts.value).toEqual({ total: 3, active: 0, completed: 3 });

    todos.toggleAll();
    expect(todos.allDone.value).toBe(false);
  });

  it("清除已完成只删已完成的那几条", () => {
    const todos = make();
    expect(todos.clearCompleted()).toBe(1);
    expect(todos.items.value.map((todo) => todo.id)).toEqual(["t1", "t3"]);
  });
});

describe("编辑", () => {
  it("提交后文本被改写，并退出编辑态", () => {
    const todos = make();
    todos.startEdit("t1");
    expect(todos.editingId.value).toBe("t1");
    expect(todos.editingText.value).toBe("写周报");

    todos.editingText.value = "写周报（含上周数据）";
    expect(todos.commitEdit()).toBe(true);
    expect(todos.items.value.find((todo) => todo.id === "t1")!.text).toBe("写周报（含上周数据）");
    expect(todos.editingId.value).toBeNull();
  });

  it("改成空白 = 不保存，原文案保留", () => {
    const todos = make();
    todos.startEdit("t1");
    todos.editingText.value = "   ";
    expect(todos.commitEdit()).toBe(false);
    expect(todos.items.value.find((todo) => todo.id === "t1")!.text).toBe("写周报");
  });

  it("取消不动原文案", () => {
    const todos = make();
    todos.startEdit("t1");
    todos.editingText.value = "乱改的";
    todos.cancelEdit();
    expect(todos.items.value.find((todo) => todo.id === "t1")!.text).toBe("写周报");
  });

  it("删掉正在编辑的那条会自动退出编辑态", () => {
    const todos = make();
    todos.startEdit("t1");
    todos.remove("t1");
    expect(todos.editingId.value).toBeNull();
  });
});

describe("筛选与搜索", () => {
  it("三个筛选档位各自的条数", () => {
    const todos = make();
    expect(todos.visible.value).toHaveLength(3);
    todos.setFilter("active");
    expect(todos.visible.value.map((todo) => todo.id)).toEqual(["t1", "t3"]);
    todos.setFilter("completed");
    expect(todos.visible.value.map((todo) => todo.id)).toEqual(["t2"]);
  });

  it("搜索大小写不敏感，且和筛选叠加", () => {
    const todos = make();
    todos.add("Review PR");
    todos.setQuery("review");
    expect(todos.visible.value.map((todo) => todo.text)).toEqual(["Review PR"]);

    todos.setFilter("completed");
    expect(todos.visible.value).toHaveLength(0);
    expect(todos.isFiltered.value).toBe(true);
  });
});

describe("重置与持久化", () => {
  it("reset 回到初始数据", () => {
    const todos = make();
    todos.add("遛狗");
    todos.setFilter("completed");
    todos.setQuery("狗");
    todos.reset();

    expect(todos.items.value.map((todo) => todo.id)).toEqual(["t1", "t2", "t3"]);
    expect(todos.filter.value).toBe("all");
    expect(todos.query.value).toBe("");
  });

  it("persist 打开时写入 localStorage，下一次创建能读回来", async () => {
    const first = createTodos({ initial, persist: true });
    first.add("遛狗");
    await Promise.resolve();

    const second = createTodos({ persist: true });
    expect(second.items.value.map((todo) => todo.text)).toContain("遛狗");
  });

  it("persist 关闭时不碰 localStorage", () => {
    const todos = make();
    todos.add("遛狗");
    expect(localStorage.length).toBe(0);
  });
});

describe("导出（人工接力的业务侧）", () => {
  it("验证码错误 → 不导出、给出错误；正确 → 生成快照", () => {
    const todos = make();
    todos.openExport();
    expect(todos.exportOpen.value).toBe(true);

    todos.captcha.value = "bad";
    expect(todos.confirmExport()).toBe(false);
    expect(todos.exported.value).toBeNull();
    expect(todos.exportError.value).toContain("验证码不正确");

    todos.captcha.value = EXPORT_CODE.toLowerCase();
    expect(todos.confirmExport()).toBe(true);
    expect(todos.exported.value?.map((todo) => todo.text)).toEqual([
      "写周报",
      "买猫粮",
      "预约牙医",
    ]);
    expect(todos.exportOpen.value).toBe(false);
  });

  it("reset 会清掉导出结果和面板状态", () => {
    const todos = make();
    todos.openExport();
    todos.captcha.value = EXPORT_CODE;
    todos.confirmExport();
    todos.reset();

    expect(todos.exported.value).toBeNull();
    expect(todos.exportOpen.value).toBe(false);
  });
});
