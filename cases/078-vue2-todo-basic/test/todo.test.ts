import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReplayLlm } from "@plingjs/agent";
import { createTodoApp, type TodoApp } from "../src/TodoApp";

let host: HTMLDivElement;
let app: TodoApp;

function setup(options: Parameters<typeof createTodoApp>[1] = {}): void {
  app?.destroy();
  host.replaceChildren();
  app = createTodoApp(host, { presence: false, onWarn: () => {}, ...options });
  void app.vm.$nextTick();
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

describe("case 078 · Vue 2.7 Todo", () => {
  it("指令把动作、记录、区域与状态接进同一份快照", () => {
    app.pling.setActiveScopes(["composer", "todos", "summary"]);
    const snapshot = app.pling.registry.snapshot();
    expect(snapshot.actions.map((action) => action.id)).toEqual(expect.arrayContaining([
      "composer_text",
      "toggle@t1",
      "remove@t1",
      "clear_completed",
    ]));
    expect(snapshot.records).toHaveLength(5);
    expect(snapshot.state.todo).toMatchObject({ total: 5, remaining: 3 });
  });

  it("Agent 通过 fill + submit 新增一条真实待办", async () => {
    await app.executor.execute("composer_text", JSON.stringify({ text: "写周报" }));
    const input = document.querySelector<HTMLInputElement>(".composer input")!;
    expect(input.value).toBe("写周报");
    await app.vm.$nextTick();
    await expect(app.executor.execute("composer_submit", "{}")).resolves.toMatchObject({ result: { ok: true } });
    await app.vm.$nextTick();
    expect(Array.from(document.querySelectorAll(".todo .text")).map((node) => node.textContent)).toContain("写周报");
    expect(app.pling.registry.snapshot().state.todo).toMatchObject({ total: 6, remaining: 4 });
  });

  it("记录级动作与 Vue 2 状态同步", async () => {
    await app.executor.execute("toggle@t2", "{}");
    await app.vm.$nextTick();
    expect(document.querySelectorAll(".todo")[1]?.classList.contains("done")).toBe(false);
    expect(app.pling.registry.snapshot().records.find((record) => record.id === "t2")?.fields.done).toBe(false);

    await app.executor.execute("remove@t2", "{}");
    await app.vm.$nextTick();
    expect(document.querySelectorAll(".todo")).toHaveLength(4);
    expect(app.pling.registry.snapshot().state.todo).toMatchObject({ total: 4, remaining: 3 });
  });

  it("问答入口复用同一份 Dock，不另起执行逻辑", async () => {
    setup({
      agent: {
        config: { baseUrl: "/llm/v1", model: "test-model", limits: { maxTurns: 100 } },
        gate: () => false,
        llm: createReplayLlm([
          { calls: [{ tool: "composer_text", args: { text: "回复客户" } }] },
          { calls: [{ tool: "composer_submit" }] },
          { content: "已经新增「回复客户」。" },
        ]),
      },
    });
    expect(app.dock).not.toBeNull();
    app.pling.setActiveScopes(["composer", "todos", "summary"]);
    document.querySelector<HTMLButtonElement>(".pling-dock__launcher")?.click();
    const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      ".pling-chat__composer textarea, .pling-chat__composer input",
    );
    const form = document.querySelector<HTMLFormElement>(".pling-chat__composer");
    if (!input || !form) throw new Error("聊天输入框不存在");
    input.value = "新增一条回复客户";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    const startedAt = Date.now();
    while (!document.body.textContent?.includes("已经新增「回复客户」。")) {
      if (Date.now() - startedAt > 2_000) throw new Error("等待 Agent 完成超时");
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await app.vm.$nextTick();
    expect(Array.from(document.querySelectorAll(".todo .text")).map((node) => node.textContent)).toContain("回复客户");
  });
});
