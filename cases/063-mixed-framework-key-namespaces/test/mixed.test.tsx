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

describe("063 · 记录 / 区域 / 状态 key 命名空间", () => {
  it("三个岛复用 inbox / summary，快照里各自落成完整身份", async () => {
    const mixed = await mountMixed();
    try {
      const snapshot = mixed.page.registry.snapshot();
      expect(snapshot.scopes.map((scope) => scope.id)).toEqual(expect.arrayContaining([
        "vue/inbox",
        "react/inbox",
        "vanilla/inbox",
      ]));
      expect(snapshot.scopes.map((scope) => scope.id)).not.toContain("inbox");
      expect(snapshot.stateViews.map((view) => view.key)).toEqual(expect.arrayContaining([
        "vue/summary",
        "react/summary",
        "vanilla/summary",
      ]));
      expect(snapshot.stateViews.map((view) => view.key)).not.toContain("summary");

      expect(mixed.vuePling.registry.isScopeActive("inbox")).toBe(true);
      expect(mixed.page.registry.isScopeActive("vue/inbox")).toBe(true);
      expect(mixed.vuePling.registry.get("draft")?.descriptor.id).toBe("vue/draft");
      expect(mixed.reactPling.registry.get("submit")?.descriptor.id).toBe("react/submit");
      expect(mixed.vanillaPling.registry.get("draft")?.descriptor.id).toBe("vanilla/draft");
    } finally {
      await mixed.destroy();
    }
  });

  it("同名记录 id 不会互相覆盖，DOM 标记与快照都带命名空间", async () => {
    const mixed = await mountMixed();
    try {
      for (const [namespace, text] of [
        ["vue", "Vue 的第一条"],
        ["react", "React 的第一条"],
        ["vanilla", "Vanilla 的第一条"],
      ] as const) {
        await mixed.execute(`${namespace}/draft`, { text });
        expect(await mixed.execute(`${namespace}/submit`)).toMatchObject({ result: { ok: true } });
      }

      const snapshot = mixed.page.registry.snapshot();
      expect(snapshot.records.map((record) => record.id)).toEqual(expect.arrayContaining([
        "vue/item-1",
        "react/item-1",
        "vanilla/item-1",
      ]));
      expect(snapshot.recordIds).toEqual(expect.arrayContaining([
        "vue/item-1",
        "react/item-1",
        "vanilla/item-1",
      ]));
      expect(snapshot.records.filter((record) => record.id === "item-1")).toEqual([]);

      expect(mixed.host.querySelector("[data-island='vue'][data-pling-scope]")?.getAttribute("data-pling-scope"))
        .toBe("vue/inbox");
      expect(mixed.host.querySelector("[data-island='react'][data-pling-scope]")?.getAttribute("data-pling-scope"))
        .toBe("react/inbox");
      expect(mixed.host.querySelector("[data-island='vanilla'][data-pling-scope]")?.getAttribute("data-pling-scope"))
        .toBe("vanilla/inbox");

      expect(mixed.host.querySelector("[data-react-tickets] [data-pling-record]")?.getAttribute("data-pling-record"))
        .toBe("react/item-1");
      expect(mixed.host.querySelector("[data-vanilla-notices] [data-pling-record]")?.getAttribute("data-pling-record"))
        .toBe("vanilla/item-1");

      expect(snapshot.state).toMatchObject({
        "vue/summary": { total: 1, last: "Vue 的第一条" },
        "react/summary": { total: 1, last: "React 的第一条" },
        "vanilla/summary": { total: 1, last: "Vanilla 的第一条" },
      });
    } finally {
      await mixed.destroy();
    }
  });

  it("行内动作 id 里的记录引用也落在本岛命名空间", async () => {
    const mixed = await mountMixed();
    try {
      const binding = mixed.vuePling.registry.get("remove@item-1");
      expect(binding).toBeUndefined();
      const off = mixed.vuePling.registry.bind({
        descriptor: { id: "remove@item-1", primitive: "click", description: "删除本岛记录" },
        isAvailable: () => true,
        run: async () => {},
      });
      expect(mixed.page.registry.get("vue/remove@vue/item-1")?.descriptor.id)
        .toBe("vue/remove@vue/item-1");
      off();
    } finally {
      await mixed.destroy();
    }
  });

  it("一个问答入口按完整动作 id 连续操作三个岛", async () => {
    const script = createScriptedLlm([
      { toolCalls: [{ id: "c1", name: toolNameOf("vue/draft"), arguments: JSON.stringify({ text: "Vue 助手草稿" }) }] },
      { toolCalls: [{ id: "c2", name: toolNameOf("vue/submit"), arguments: "{}" }] },
      { toolCalls: [{ id: "c3", name: toolNameOf("react/draft"), arguments: JSON.stringify({ text: "React 助手工单" }) }] },
      { toolCalls: [{ id: "c4", name: toolNameOf("react/submit"), arguments: "{}" }] },
      { toolCalls: [{ id: "c5", name: toolNameOf("vanilla/draft"), arguments: JSON.stringify({ text: "Vanilla 助手通知" }) }] },
      { toolCalls: [{ id: "c6", name: toolNameOf("vanilla/submit"), arguments: "{}" }] },
      { content: "三个岛都处理好了" },
    ]);
    const mixed = await mountMixed({ dock: true, llm: script.llm });
    try {
      await act(async () => {
        const field = dockInput(mixed.host);
        const prototype = field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")!.set!;
        setter.call(field, "三个岛各提交一条");
        field.dispatchEvent(new Event("input", { bubbles: true }));
        dockForm(mixed.host).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        await waitFor(() => mixed.events.some((event) => event.type === "final"));
      });

      expect(script.calls()).toBe(7);
      expect(mixed.host.querySelector("[data-vue-notes]")?.textContent).toContain("Vue 助手草稿");
      expect(mixed.host.querySelector("[data-react-tickets]")?.textContent).toContain("React 助手工单");
      expect(mixed.host.querySelector("[data-vanilla-notices]")?.textContent).toContain("Vanilla 助手通知");
    } finally {
      await mixed.destroy();
    }
  });
});
