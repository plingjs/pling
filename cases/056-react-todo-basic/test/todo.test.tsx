import { StrictMode, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createExecutor, createPolicy } from "@plingjs/core";
import { createPling, PlingProvider } from "@plingjs/react";
import { TodoApp } from "../src/TodoApp";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;
let host: HTMLDivElement | null = null;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.innerHTML = "";
});

async function render(node: ReactNode): Promise<void> {
  await act(async () => root!.render(node));
}

function setup() {
  const pling = createPling({ onWarn: () => {} });
  const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });
  return { pling, executor };
}

describe("case 056 · React Todo", () => {
  it("通过动作填写并提交，真实改到 React 页面", async () => {
    const { pling, executor } = setup();
    await render(<PlingProvider pling={pling}><TodoApp /></PlingProvider>);

    expect(pling.registry.snapshot().actions.find((action) => action.id === "composer_text")?.params).toMatchObject({
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    });
    expect(pling.registry.snapshot().records).toMatchObject([
      { id: "t1", fields: { text: "读完《设计数据密集型应用》第 3 章", done: false }, scope: "todos" },
      { id: "t2", fields: { text: "给猫买猫粮", done: true }, scope: "todos" },
      { id: "t3", fields: { text: "预约牙医", done: false }, scope: "todos" },
      { id: "t4", fields: { text: "整理本周会议纪要", done: false }, scope: "todos" },
      { id: "t5", fields: { text: "给绿植浇水", done: true }, scope: "todos" },
    ]);
    expect(pling.registry.snapshot().scopes.find((scope) => scope.id === "todos")).toMatchObject({
      label: "待办列表",
      role: "list",
      active: true,
    });
    expect(pling.registry.snapshot().state).toMatchObject({
      todo: {
        total: 5,
        remaining: 3,
        items: [
          { id: "t1", text: "读完《设计数据密集型应用》第 3 章", done: false },
          { id: "t2", text: "给猫买猫粮", done: true },
          { id: "t3", text: "预约牙医", done: false },
          { id: "t4", text: "整理本周会议纪要", done: false },
          { id: "t5", text: "给绿植浇水", done: true },
        ],
      },
    });

    await act(async () => {
      await executor.execute("composer_text", JSON.stringify({ text: "写周报" }));
    });
    expect((document.querySelector(".composer input") as HTMLInputElement).value).toBe("写周报");

    await act(async () => {
      await executor.execute("composer_submit", "{}");
    });
    expect(document.querySelectorAll(".todo")).toHaveLength(6);
    expect(document.body.textContent).toContain("写周报");
  });

  it("行内动作按 id 精确命中，删除不可逆动作发出后行消失", async () => {
    const { pling, executor } = setup();
    await render(<PlingProvider pling={pling}><TodoApp /></PlingProvider>);

    expect(pling.registry.snapshot().actions.map((action) => action.id)).toContain("remove@t2");
    await act(async () => {
      const out = await executor.execute("remove@t2", "{}");
      expect(out).toMatchObject({ result: { ok: true } });
    });
    expect(document.body.textContent).not.toContain("给猫买猫粮");
  });

  it("StrictMode 下提交一次只新增一条待办", async () => {
    const { pling, executor } = setup();
    await render(
      <StrictMode>
        <PlingProvider pling={pling}><TodoApp /></PlingProvider>
      </StrictMode>,
    );

    await act(async () => {
      await executor.execute("composer_text", JSON.stringify({ text: "写周报" }));
    });
    expect((document.querySelector(".composer input") as HTMLInputElement).value).toBe("写周报");

    await act(async () => {
      await executor.execute("composer_submit", "{}");
    });

    expect(document.querySelectorAll(".todo")).toHaveLength(6);
    expect(Array.from(document.querySelectorAll(".todo .text")).filter((node) => node.textContent === "写周报")).toHaveLength(1);
    expect((document.querySelector(".composer input") as HTMLInputElement).value).toBe("");
  });

  it("未注册动作绝不兜底", async () => {
    const { executor } = setup();
    await render(<PlingProvider pling={createPling({ onWarn: () => {} })}><div>空页面</div></PlingProvider>);
    await expect(executor.execute("click_anything", "{}")).resolves.toMatchObject({
      error: { code: "ACTION_NOT_FOUND" },
    });
  });
});

