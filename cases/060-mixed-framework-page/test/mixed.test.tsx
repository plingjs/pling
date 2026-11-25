import { describe, expect, it } from "vitest";
import { act } from "react";
import { toolNameOf } from "@plingjs/agent";
import { createScriptedLlm, dockForm, dockInput, mountMixed } from "./harness";

async function waitFor(read: () => boolean, timeoutMs = 5_000): Promise<void> {
  const startedAt = Date.now();
  while (!read()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待超时");
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe("060 · 混合框架页面", () => {
  it("三个岛共享 registry / scopes，快照里同时出现三组动作与记录", async () => {
    const mixed = await mountMixed();
    try {
      expect(mixed.vuePling.registry).toBe(mixed.page.registry);
      expect(mixed.reactPling.registry).toBe(mixed.page.registry);
      expect(mixed.vanillaPling.registry).toBe(mixed.page.registry);
      expect(mixed.vuePling.scopes).toBe(mixed.page.scopes);
      expect(mixed.reactPling.scopes).toBe(mixed.page.scopes);
      expect(mixed.vanillaPling.scopes).toBe(mixed.page.scopes);

      const snapshot = mixed.page.registry.snapshot();
      expect(snapshot.actions.map((action) => action.id)).toEqual(expect.arrayContaining([
        "vue_todo_text",
        "vue_toggle@v1",
        "react_approve@r1",
        "react_reject@r1",
        "vanilla_notice_text",
        "vanilla_notice_dismiss@n1",
      ]));
      expect(snapshot.unavailable.map((action) => action.id)).toEqual(expect.arrayContaining([
        "vue_todo_add",
        "vanilla_notice_add",
      ]));
      expect(snapshot.records.map((record) => record.id)).toEqual(expect.arrayContaining([
        "v1",
        "v2",
        "r1",
        "r2",
        "n1",
        "n2",
      ]));
      expect(snapshot.scopes.map((scope) => scope.id)).toEqual(expect.arrayContaining([
        "vue-todos",
        "react-approvals",
        "vanilla-notices",
      ]));
      expect(mixed.page.scopes.activeScopes()).toEqual(new Set([
        "vue-todos",
        "react-approvals",
        "vanilla-notices",
      ]));
    } finally {
      await mixed.destroy();
    }
  });

  it("同一个执行器可以连续操作三个岛，动态状态立即进同一份快照", async () => {
    const mixed = await mountMixed();
    try {
      await mixed.execute("vue_todo_text", { text: "写周报" });
      expect((await mixed.execute("vue_todo_add")).result).toMatchObject({ result: { ok: true } });
      expect(mixed.host.querySelector("[data-island='vue']")?.textContent).toContain("写周报");
      expect(mixed.page.registry.snapshot().records.map((record) => record.id)).toContain("v3");

      const approved = await mixed.execute("react_approve@r1");
      expect(approved.result).toMatchObject({ result: { ok: true } });
      expect(
        mixed.host.querySelector("[data-approval-id='r1'] [data-approval-status]")?.textContent,
      ).toBe("已通过");
      expect((await mixed.execute("react_approve@r1")).result).toMatchObject({
        error: { code: "ACTION_UNAVAILABLE" },
      });

      await mixed.execute("vanilla_notice_text", { text: "今晚 20:00 发布" });
      expect((await mixed.execute("vanilla_notice_add")).result).toMatchObject({ result: { ok: true } });
      expect(mixed.host.querySelector("[data-island='vanilla']")?.textContent).toContain("今晚 20:00 发布");
      expect(mixed.page.registry.snapshot().records.map((record) => record.id)).toContain("n3");

      expect((await mixed.execute("vanilla_notice_dismiss@n1")).result).toMatchObject({ result: { ok: true } });
      expect(mixed.host.querySelector("[data-notice-id='n1']")).toBeNull();
    } finally {
      await mixed.destroy();
    }
  });

  it("卸载一个岛只移除自己的声明，页面与其他岛继续工作", async () => {
    const mixed = await mountMixed();
    try {
      await mixed.unmountVue();
      let snapshot = mixed.page.registry.snapshot();
      expect(snapshot.actions.map((action) => action.id)).not.toContain("vue_todo_add");
      expect(snapshot.actions.map((action) => action.id)).toEqual(expect.arrayContaining([
        "react_approve@r1",
        "vanilla_notice_text",
      ]));
      expect(snapshot.unavailable.map((action) => action.id)).toContain("vanilla_notice_add");
      expect(mixed.page.scopes.isDeclared("vue-todos")).toBe(false);
      expect(mixed.page.scopes.isDeclared("react-approvals")).toBe(true);

      expect((await mixed.execute("react_approve@r1")).result).toMatchObject({ result: { ok: true } });
      await mixed.execute("vanilla_notice_text", { text: "Vue 卸载后仍可用" });
      expect((await mixed.execute("vanilla_notice_add")).result).toMatchObject({ result: { ok: true } });
      expect(mixed.host.textContent).toContain("Vue 卸载后仍可用");

      await mixed.destroyVanilla();
      snapshot = mixed.page.registry.snapshot();
      expect(snapshot.actions.map((action) => action.id)).not.toContain("vanilla_notice_add");
      expect(mixed.page.scopes.isDeclared("react-approvals")).toBe(true);
      expect((await mixed.execute("react_reject@r2", {}, false)).result).toMatchObject({
        error: { code: "PERMISSION_DENIED" },
      });
    } finally {
      await mixed.destroy();
    }
  });

  it("动作 id 在整页唯一：跨岛重名立即失败，不静默覆盖", async () => {
    const mixed = await mountMixed();
    try {
      const duplicate = document.createElement("button");
      duplicate.textContent = "重复";
      mixed.host.append(duplicate);
      expect(() => {
        try {
          mixed.vanillaPling.tool(duplicate, { id: "vue_todo_add", desc: "跨岛重复动作" });
        } catch (error) {
          expect(error).toMatchObject({ code: "DUPLICATE_ACTION_ID" });
          throw error;
        }
      }).toThrow(/action id 重复/);
      expect(mixed.page.registry.get("vue_todo_add")).toBeDefined();
    } finally {
      await mixed.destroy();
    }
  });

  it("一个问答入口按顺序操作三个岛", async () => {
    const script = createScriptedLlm([
      { toolCalls: [{ id: "c1", name: toolNameOf("vue_todo_text"), arguments: JSON.stringify({ text: "写周报" }) }] },
      { toolCalls: [{ id: "c2", name: toolNameOf("vue_todo_add"), arguments: "{}" }] },
      { toolCalls: [{ id: "c3", name: toolNameOf("react_approve@r1"), arguments: "{}" }] },
      { toolCalls: [{ id: "c4", name: toolNameOf("vanilla_notice_text"), arguments: JSON.stringify({ text: "审批已处理" }) }] },
      { toolCalls: [{ id: "c5", name: toolNameOf("vanilla_notice_add"), arguments: "{}" }] },
      { content: "三个区域都处理好了" },
    ]);
    const mixed = await mountMixed({ dock: true, llm: script.llm });
    try {
      await act(async () => {
        const field = dockInput(mixed.host);
        const prototype = field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")!.set!;
        setter.call(field, "新增待办、批准报销，再发一条通知");
        field.dispatchEvent(new Event("input", { bubbles: true }));
        dockForm(mixed.host).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        await waitFor(() => mixed.events.some((event) => event.type === "final"));
      });

      expect(script.calls()).toBe(6);
      expect(mixed.host.querySelector("[data-island='vue']")?.textContent).toContain("写周报");
      expect(
        mixed.host.querySelector("[data-approval-id='r1'] [data-approval-status]")?.textContent,
      ).toBe("已通过");
      expect(mixed.host.querySelector("[data-island='vanilla']")?.textContent).toContain("审批已处理");
      expect(mixed.events.filter((event) => event.type === "tool_call")).toHaveLength(5);
      expect(mixed.events.filter((event) => event.type === "tool_result")).toHaveLength(5);
      expect(mixed.events.some((event) => event.type === "error")).toBe(false);
      expect(mixed.host.textContent).toContain("三个区域都处理好了");
    } finally {
      await mixed.destroy();
    }
  });
});
