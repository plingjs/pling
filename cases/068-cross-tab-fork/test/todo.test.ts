import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReplayLlm } from "@plingjs/agent";
import { createExecutor, createPolicy } from "@plingjs/core";
import { createTodoApp, type TodoApp, type TodoAppOptions } from "../src/TodoApp";

let host: HTMLDivElement;
let app: TodoApp;

function setup(options: TodoAppOptions = {}): void {
  app?.destroy();
  host.replaceChildren();
  app = createTodoApp(host, { presence: false, onWarn: () => {}, ...options });
}

function click(element: Element | null): void {
  if (!element) throw new Error("要点击的元素不存在");
  (element as HTMLElement).click();
}

function say(text: string): void {
  const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(".pling-chat__composer textarea, .pling-chat__composer input");
  const form = document.querySelector<HTMLFormElement>(".pling-chat__composer");
  if (!input || !form) throw new Error("聊天输入框不存在");
  const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")!.set!;
  setter.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}

async function waitFor(read: () => boolean, timeoutMs = 2_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  setup();
});

afterEach(() => {
  app?.destroy();
  host.remove();
  document.body.innerHTML = "";
});

describe("case 068 · 跨标签页任务分叉（业务页）", () => {
  it("原生 DOM 上的声明进入同一份快照：动作 / 记录 / 区域 / 只读状态", () => {
    const snapshot = app.pling.registry.snapshot();

    expect(snapshot.actions.find((action) => action.id === "composer_text")).toMatchObject({
      primitive: "type",
      description: "填写要新增的待办内容",
      kind: "write",
      params: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
      },
    });
    expect(snapshot.records).toMatchObject([
      { id: "t1", label: "待办：读完《设计数据密集型应用》第 3 章", fields: { text: "读完《设计数据密集型应用》第 3 章", done: false }, scope: "todos" },
      { id: "t2", fields: { text: "给猫买猫粮", done: true }, scope: "todos" },
      { id: "t3", fields: { text: "预约牙医", done: false }, scope: "todos" },
      { id: "t4", fields: { text: "整理本周会议纪要", done: false }, scope: "todos" },
      { id: "t5", fields: { text: "给绿植浇水", done: true }, scope: "todos" },
    ]);
    expect(snapshot.scopes.find((scope) => scope.id === "todos")).toMatchObject({
      label: "待办列表",
      role: "list",
      active: true,
    });
    expect(snapshot.state).toMatchObject({
      todo: {
        total: 5,
        remaining: 3,
        items: [
          { id: "t1", done: false },
          { id: "t2", done: true },
          { id: "t3", done: false },
          { id: "t4", done: false },
          { id: "t5", done: true },
        ],
      },
    });
    expect(app.pling.registry.get("pling_scroll_todos")).toBeDefined();
  });

  it("通过 fill 写输入框、再执行提交，真实新增一条 DOM 待办", async () => {
    const out = await app.executor.execute("composer_text", JSON.stringify({ text: "写周报" }));
    expect(out).toMatchObject({ result: { ok: true } });

    const input = document.querySelector<HTMLInputElement>("[data-composer-input]")!;
    expect(input.value).toBe("写周报");
    expect(app.pling.registry.snapshot().actions.map((action) => action.id)).toContain("composer_submit");

    await expect(app.executor.execute("composer_submit", "{}")).resolves.toMatchObject({ result: { ok: true } });
    expect(document.querySelectorAll(".todo")).toHaveLength(6);
    expect(Array.from(document.querySelectorAll(".todo .text")).map((node) => node.textContent)).toContain("写周报");
    expect(input.value).toBe("");
    expect(app.pling.registry.snapshot().state.todo).toMatchObject({ total: 6, remaining: 4 });
    expect(app.pling.registry.snapshot().records.some((record) => record.fields.text === "写周报")).toBe(true);
  });

  it("行内动作按 id 精确命中：切换完成、删除后动作与记录同步消失", async () => {
    await expect(app.executor.execute("toggle@t2", "{}")).resolves.toMatchObject({ result: { ok: true } });
    const row = document.querySelectorAll<HTMLLIElement>(".todo")[1]!;
    expect(row.classList.contains("done")).toBe(false);
    expect(app.pling.registry.snapshot().records.find((record) => record.id === "t2")?.fields.done).toBe(false);

    await expect(app.executor.execute("remove@t2", "{}")).resolves.toMatchObject({ result: { ok: true } });
    expect(document.body.textContent).not.toContain("给猫买猫粮");
    expect(app.pling.registry.get("remove@t2")).toBeUndefined();
    expect(app.pling.registry.snapshot().records.some((record) => record.id === "t2")).toBe(false);
    expect(app.pling.registry.snapshot().state.todo).toMatchObject({ total: 4, remaining: 3 });
  });

  it("清除已完成只删 done 行，并同步统计与可用性", async () => {
    await expect(app.executor.execute("clear_completed", "{}")).resolves.toMatchObject({ result: { ok: true } });
    expect(document.querySelectorAll(".todo")).toHaveLength(3);
    expect(document.body.textContent).not.toContain("给猫买猫粮");
    expect(document.body.textContent).not.toContain("给绿植浇水");
    expect(document.querySelector("[data-total]")?.textContent).toBe("3 条待办");
    expect(app.pling.registry.snapshot().actions.map((action) => action.id)).not.toContain("clear_completed");
  });

  it("未注册动作绝不兜底", async () => {
    await expect(app.executor.execute("click_anything", "{}")).resolves.toMatchObject({
      error: { code: "ACTION_NOT_FOUND" },
    });
    await expect(app.executor.execute("remove@t999", "{}")).resolves.toMatchObject({
      error: { code: "ACTION_NOT_FOUND" },
    });
  });

  it("销毁后所有动作、记录与状态都被注销", () => {
    app.destroy();
    const snapshot = app.pling.registry.snapshot();
    expect(snapshot.actions).toHaveLength(0);
    expect(snapshot.recordsTotal).toBe(0);
    expect(snapshot.state).toEqual({});
    expect(document.body.textContent).toBe("");
  });

  it("打开 L1 派生后，显式声明与测试台都不会被重复派生", () => {
    setup({ derive: true });
    expect(app.pling.derived()?.ids()).toEqual([]);
  });

  it("浮动问答入口让模型连续填表并提交，真实新增一条 DOM 待办", async () => {
    setup({
      agent: {
        config: {
          baseUrl: "/llm/v1",
          model: "test-model",
          limits: { maxTurns: 100 },
        },
        gate: () => false,
        llm: createReplayLlm([
          { calls: [{ tool: "composer_text", args: { text: "写周报" } }] },
          { calls: [{ tool: "composer_submit" }] },
          { content: "已经把「写周报」加进列表了。" },
        ]),
      },
    });

    click(document.querySelector(".pling-dock__launcher"));
    say("新增一条写周报");
    await waitFor(() => document.body.textContent?.includes("已经把「写周报」加进列表了。") ?? false);

    const texts = Array.from(document.querySelectorAll(".todo .text")).map((node) => node.textContent);
    expect(texts).toContain("写周报");
    expect(app.pling.registry.snapshot().state.todo).toMatchObject({ total: 6, remaining: 4 });
    expect(document.querySelector(".pling-chat")!.textContent).not.toContain("composer_text");
  });

});
