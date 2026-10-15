import { describe, expect, it } from "vitest";
import { createTodo } from "../src/todo/createTodo";
import { createToolkit } from "../src/toolkit/registry";

describe("工具面板 = 同一份函数（注入路径）", () => {
  it("面板调用与界面调用效果完全一致", () => {
    const toolkit = createToolkit();
    const todo = createTodo(toolkit);

    todo.addTodo("买牛奶"); // 界面路径
    toolkit.invoke("add_todo", ["写代码"]); // 面板路径
    expect(todo.todos.map((t) => t.text)).toEqual(["买牛奶", "写代码"]);

    const firstId = todo.todos[0]!.id;
    toolkit.invoke("toggle_todo", [firstId]);
    expect(todo.todos[0]!.done).toBe(true);

    toolkit.invoke("remove_todo", [firstId]);
    expect(todo.todos.map((t) => t.text)).toEqual(["写代码"]);
  });

  it("两条路径都会经过拦截器（插入/拦截成立）", () => {
    const toolkit = createToolkit();
    const todo = createTodo(toolkit);
    const seen: string[] = [];
    toolkit.intercept((call) => seen.push(`${call.source}:${call.id}`));

    todo.addTodo("A");
    toolkit.invoke("add_todo", ["B"]);
    expect(seen).toEqual(["ui:add_todo", "panel:add_todo"]);
  });

  it("筛选与清除已完成", () => {
    const toolkit = createToolkit();
    const todo = createTodo(toolkit);
    todo.addTodo("A");
    toolkit.invoke("add_todo", ["B"]);
    toolkit.invoke("toggle_todo", [todo.todos[0]!.id]);

    toolkit.invoke("set_filter", ["active"]);
    expect(todo.visible.map((t) => t.text)).toEqual(["B"]);

    toolkit.invoke("clear_completed");
    expect(todo.todos.map((t) => t.text)).toEqual(["B"]);
  });

  it("未注册的工具直接报错（不兜底）", () => {
    const toolkit = createToolkit();
    expect(() => toolkit.invoke("nope")).toThrow(/未注册/);
  });
});
