import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createReplayLlm } from "@plingjs/agent";
import { createExecutor, createPolicy } from "@plingjs/core";
import { createPling, PlingProvider } from "@plingjs/react";
import { App } from "../src/App";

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
  document.body.innerHTML = "";
  root = null;
  host = null;
});

async function mountApp(locale: "en" | "zh" = "en") {
  const warnings: string[] = [];
  const pling = createPling({
    presence: false,
    onWarn: (message) => warnings.push(message),
    ui: { locale: locale === "zh" ? "zh-CN" : "en-US" },
    agent: { llm: createReplayLlm([]) },
  });
  const executor = createExecutor({ registry: pling.registry, policy: createPolicy(async () => true) });

  await act(async () => {
    root!.render(
      <PlingProvider pling={pling}>
        <App locale={locale} />
      </PlingProvider>,
    );
  });

  return { executor, pling, warnings };
}

describe("R-03 · a usable React Todo agent", () => {
  it("declares one region, task records, and only the three intended controls", async () => {
    const { pling, warnings } = await mountApp();
    const snapshot = pling.registry.snapshot();

    expect(snapshot.scopes.find((scope) => scope.id === "todo")).toMatchObject({
      label: "Tasks",
      description: "The task list and the form for adding a new task.",
      role: "main",
    });
    expect(snapshot.records.map((record) => record.id)).toEqual(["t1", "t2", "t3"]);
    expect(snapshot.records[0]?.fields).toEqual({ text: "Review the launch checklist", status: "open" });
    expect(snapshot.actions.map((action) => action.id)).toEqual(expect.arrayContaining([
      "composer_text",
      "toggle@t1",
      "toggle@t2",
      "toggle@t3",
    ]));
    expect(snapshot.actions.map((action) => action.id)).not.toContain("composer_submit");
    expect(warnings).toEqual([]);
  });

  it("adds a task through the input and submit controls used by a person", async () => {
    const { executor, pling } = await mountApp();

    await act(async () => {
      await expect(executor.execute("composer_text", JSON.stringify({ text: "Write the weekly report" })))
        .resolves.toMatchObject({ result: { ok: true } });
    });
    expect((document.querySelector("#new-task") as HTMLInputElement).value).toBe("Write the weekly report");
    expect(pling.registry.snapshot().actions.map((action) => action.id)).toContain("composer_submit");

    await act(async () => {
      await expect(executor.execute("composer_submit", "{}")).resolves.toMatchObject({ result: { ok: true } });
    });

    const texts = Array.from(document.querySelectorAll(".task__text")).map((node) => node.textContent);
    expect(texts).toContain("Write the weekly report");
    expect(document.querySelectorAll(".task")).toHaveLength(4);
  });

  it("marks one record without changing the other rows", async () => {
    const { executor, pling } = await mountApp();

    await act(async () => {
      await expect(executor.execute("toggle@t2", "{}")).resolves.toMatchObject({ result: { ok: true } });
    });

    expect(pling.registry.snapshot().records.find((record) => record.id === "t2")?.fields.status).toBe("completed");
    expect(pling.registry.snapshot().records.find((record) => record.id === "t1")?.fields.status).toBe("open");
  });

  it.each([
    { locale: "en" as const, reason: "The list has eight tasks, including completed tasks. This example does not support deletion.", complete: "completed", empty: "The input is empty." },
    { locale: "zh" as const, reason: "待办列表已满（8 条，包含已完成的待办）。本示例不支持删除。", complete: "已完成", empty: "输入框是空的" },
  ])("keeps a full list unavailable after completion ($locale)", async ({ locale, reason, complete, empty }) => {
    const { executor, pling } = await mountApp(locale);

    for (let index = 1; index <= 5; index += 1) {
      await act(async () => {
        await expect(executor.execute("composer_text", JSON.stringify({ text: `Task ${index}` })))
          .resolves.toMatchObject({ result: { ok: true } });
      });
      await act(async () => {
        await expect(executor.execute("composer_submit", "{}")).resolves.toMatchObject({ result: { ok: true } });
      });
    }

    const assertFull = () => {
      const snapshot = pling.registry.snapshot();
      expect(snapshot.records).toHaveLength(8);
      expect(document.querySelectorAll(".task")).toHaveLength(8);
      expect(document.querySelector<HTMLButtonElement>(".composer button")?.disabled).toBe(true);
      expect(snapshot.actions.map((action) => action.id)).not.toContain("composer_submit");
      const unavailableReason = snapshot.unavailable.find((action) => action.id === "composer_submit")?.reason;
      expect(unavailableReason).toContain(reason);
      expect(unavailableReason).not.toContain(empty);
    };
    assertFull(); // The full-list reason takes priority even when the input is empty.

    await act(async () => {
      await expect(executor.execute("composer_text", JSON.stringify({ text: "One too many" })))
        .resolves.toMatchObject({ result: { ok: true } });
    });
    assertFull();

    await act(async () => {
      await expect(executor.execute("toggle@t1", "{}")).resolves.toMatchObject({ result: { ok: true } });
    });
    expect(pling.registry.snapshot().records.find((record) => record.id === "t1")?.fields.status).toBe(complete);
    assertFull();

    // Direct form submission must also respect capacity, not just disabled/tool state.
    await act(async () => {
      document.querySelector(".composer")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    assertFull();
    expect(document.querySelector<HTMLInputElement>("#new-task")?.value).toBe("One too many");
    expect(Array.from(document.querySelectorAll(".task__text")).map((node) => node.textContent))
      .not.toContain("One too many");
  });
});
