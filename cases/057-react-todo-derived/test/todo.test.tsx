import { StrictMode, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
  await flushDerive();
}

async function flushDerive(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function setup() {
  const pling = createPling({ derive: true, onWarn: () => {} });
  const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });
  return { pling, executor };
}

const texts = () => Array.from(document.querySelectorAll(".todo .text")).map((node) => node.textContent);

describe("case 057 · React Todo L1 自动派生", () => {
  it("只声明输入框，按钮全部从 DOM 派生：id 带行身份、来源可辨、危险文案标 danger", async () => {
    const { pling } = setup();
    await render(<PlingProvider pling={pling}><TodoApp /></PlingProvider>);

    expect(pling.derived()!.ids()).toEqual([
      "add",
      "complete@t1", "remove@t1",
      "cancel@t2", "remove@t2",
      "complete@t3", "remove@t3",
      "complete@t4", "remove@t4",
      "cancel@t5", "remove@t5",
      "clear",
    ]);

    const snapshot = pling.registry.snapshot();
    expect(snapshot.actions.find((action) => action.id === "composer_text")).toMatchObject({ source: "declared" });
    expect(pling.registry.get("add")!.descriptor).toMatchObject({
      source: "derived",
      primitive: "click",
      description: 'Click "新增"',
    });
    expect(snapshot.actions.find((action) => action.id === "remove@t1")).toMatchObject({
      source: "derived",
      kind: "danger",
      approval: "ask-always",
    });
    expect(document.querySelector(".remove")!.getAttribute("data-pling-derived")).toBe("remove@t1");
  });

  it("填输入框 → 执行派生「新增」：业务真的多一条，并自动派生出新行的动作", async () => {
    const { pling, executor } = setup();
    await render(<PlingProvider pling={pling}><TodoApp /></PlingProvider>);

    await act(async () => {
      await executor.execute("composer_text", JSON.stringify({ text: "写周报" }));
    });
    await act(async () => {
      await executor.execute("add", "{}");
    });
    await flushDerive();

    expect(texts()).toHaveLength(6);
    expect(texts()).toContain("写周报");
    expect(pling.derived()!.ids()).toEqual(expect.arrayContaining(["complete@t6", "remove@t6"]));
  });

  it("派生动作走同一条执行路径：删行、勾选都直接改 React 状态", async () => {
    const { pling, executor } = setup();
    await render(<PlingProvider pling={pling}><TodoApp /></PlingProvider>);

    await act(async () => {
      await executor.execute("remove@t2", "{}");
    });
    expect(texts()).not.toContain("给猫买猫粮");

    await act(async () => {
      await executor.execute("complete@t1", "{}");
    });
    expect(pling.registry.snapshot().records.find((record) => record.id === "t1")?.fields).toMatchObject({ done: true });
  });

  it("演示控制台整块忽略；输入框的显式声明仍然保留", async () => {
    const { pling } = setup();
    await render(<PlingProvider pling={pling}><TodoApp /></PlingProvider>);

    const ids = pling.derived()!.ids();
    expect(ids).not.toContain("execute");
    expect(ids).not.toContain("click");
    expect(pling.registry.snapshot().actions.map((action) => action.id)).toContain("composer_text");
    const console_ = document.querySelector("[data-pling-ignore]")!;
    for (const button of console_.querySelectorAll("button")) {
      expect(button.getAttribute("data-pling-derived")).toBeNull();
    }
  });

  it("StrictMode 下派生动作不重复，提交一次只新增一条", async () => {
    const { pling, executor } = setup();
    await render(
      <StrictMode>
        <PlingProvider pling={pling}><TodoApp /></PlingProvider>
      </StrictMode>,
    );

    const ids = pling.derived()!.ids();
    expect(ids.filter((id) => id === "add")).toHaveLength(1);
    expect(ids.filter((id) => id === "remove@t1")).toHaveLength(1);

    await act(async () => {
      await executor.execute("composer_text", JSON.stringify({ text: "写周报" }));
    });
    await act(async () => {
      await executor.execute("add", "{}");
    });
    await flushDerive();
    expect(texts().filter((text) => text === "写周报")).toHaveLength(1);
  });
});
