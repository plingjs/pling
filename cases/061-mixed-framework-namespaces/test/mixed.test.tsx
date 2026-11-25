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

describe("061 · 动作 id 命名空间", () => {
  it("三个岛复用局部 draft / submit，底层快照只有完整 id", async () => {
    const mixed = await mountMixed();
    try {
      const snapshot = mixed.page.registry.snapshot();
      const ids = snapshot.actions.map((action) => action.id);
      expect(ids).toEqual(expect.arrayContaining([
        "vue/draft",
        "vue/quick",
        "react/draft",
        "vanilla/draft",
      ]));
      expect(snapshot.unavailable.map((action) => action.id)).toEqual(expect.arrayContaining([
        "vue/submit",
        "react/submit",
        "vanilla/submit",
      ]));
      expect(ids).not.toContain("draft");
      expect(ids).not.toContain("submit");

      expect(mixed.page.registry.get("draft")).toBeUndefined();
      expect(mixed.vuePling.registry.get("draft")?.descriptor.id).toBe("vue/draft");
      expect(mixed.reactPling.registry.get("submit")?.descriptor.id).toBe("react/submit");
      expect(mixed.vanillaPling.registry.get("submit")?.descriptor.id).toBe("vanilla/submit");
    } finally {
      await mixed.destroy();
    }
  });

  it("同一个执行器按命名空间分别填写并提交三个岛", async () => {
    const mixed = await mountMixed();
    try {
      await mixed.execute("vue/draft", { text: "Vue 的周会结论" });
      expect(await mixed.execute("vue/submit")).toMatchObject({ result: { ok: true } });
      expect(mixed.host.querySelector("[data-vue-notes]")?.textContent).toContain("Vue 的周会结论");

      await mixed.execute("react/draft", { text: "React 的打印机故障" });
      expect(await mixed.execute("react/submit")).toMatchObject({ result: { ok: true } });
      expect(mixed.host.querySelector("[data-react-tickets]")?.textContent).toContain("React 的打印机故障");

      await mixed.execute("vanilla/draft", { text: "原生 JS 的维护通知" });
      expect(await mixed.execute("vanilla/submit")).toMatchObject({ result: { ok: true } });
      expect(mixed.host.querySelector("[data-vanilla-notices]")?.textContent).toContain("原生 JS 的维护通知");
    } finally {
      await mixed.destroy();
    }
  });

  it("Vue 复合动作的局部步骤仍落在 vue/ 命名空间", async () => {
    const mixed = await mountMixed();
    try {
      const result = await mixed.execute("vue/quick");
      expect(result).toMatchObject({ result: { ok: true } });
      expect(mixed.host.querySelector("[data-vue-notes]")?.textContent).toContain("来自 Vue 复合动作的示例草稿");
    } finally {
      await mixed.destroy();
    }
  });

  it("一个问答入口用完整 id 连续操作三个岛", async () => {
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
