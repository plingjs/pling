import { describe, expect, it } from "vitest";
import { createExecutor, createPolicy, type HandoffRequest } from "@plingjs/core";
import { mountCase } from "./harness";

describe("064 · feedback id 与指引目标命名空间", () => {
  it("两个岛复用 required，快照里分别落成本岛反馈", async () => {
    const harness = await mountCase();
    try {
      harness.host.querySelector<HTMLButtonElement>('[data-submit="left"]')!.click();
      harness.host.querySelector<HTMLButtonElement>('[data-submit="right"]')!.click();
      await harness.flush();

      expect(harness.page.registry.snapshot().feedback).toEqual(expect.arrayContaining([
        expect.objectContaining({
          id: "left/required",
          message: "请先填写审核意见",
          field: "text",
          scope: "left/form",
        }),
        expect.objectContaining({
          id: "right/required",
          message: "请先填写审核意见",
          field: "text",
          scope: "right/form",
        }),
      ]));
      expect(harness.page.registry.snapshot().feedback.map((item) => item.id)).not.toContain("required");
    } finally {
      harness.destroy();
    }
  });

  it("v-guide-target 登记完整 id，handoff 高亮目标也在绑定时补全", async () => {
    const harness = await mountCase();
    try {
      expect(harness.page.registry.markGuideTarget("left/focus", "waiting")).toBe(true);
      expect(harness.page.registry.markGuideTarget("right/focus", "idle")).toBe(true);
      expect(harness.page.registry.markGuideTarget("focus", "idle")).toBe(false);

      expect(harness.page.registry.get("left/verify")?.handoff?.steps).toEqual([
        { text: "确认光圈落在本岛输入框", highlight: "left/focus" },
        { text: "再确认本岛保存按钮", highlight: "left/submit" },
      ]);
      expect(harness.page.registry.get("right/verify")?.handoff?.steps).toEqual([
        { text: "确认光圈落在本岛输入框", highlight: "right/focus" },
        { text: "再确认本岛保存按钮", highlight: "right/submit" },
      ]);
    } finally {
      harness.destroy();
    }
  });

  it("共享执行器收到的 handoff 请求带本岛高亮身份", async () => {
    const harness = await mountCase();
    try {
      let request: HandoffRequest | undefined;
      const executor = createExecutor({
        registry: harness.page.registry,
        policy: createPolicy(async () => true),
        handoff: async (incoming) => {
          request = incoming;
          incoming.onStep?.(1);
          return "done";
        },
      });

      const result = await executor.execute("left/verify", "{}");
      expect(result).toMatchObject({ result: { ok: true, handoff: { actor: "user" } } });
      expect(request?.steps?.map((step) => step.highlight)).toEqual(["left/focus", "left/submit"]);
    } finally {
      harness.destroy();
    }
  });

  it("两个岛的动作与业务列表仍然各自独立", async () => {
    const harness = await mountCase();
    try {
      const executor = createExecutor({
        registry: harness.page.registry,
        policy: createPolicy(async () => true),
      });
      await executor.execute("left/draft", JSON.stringify({ text: "左岛意见" }));
      await executor.execute("left/submit", "{}");
      await executor.execute("right/draft", JSON.stringify({ text: "右岛意见" }));
      await executor.execute("right/submit", "{}");
      await harness.flush();

      expect(harness.host.querySelector('[data-list="left"]')?.textContent).toContain("左岛意见");
      expect(harness.host.querySelector('[data-list="left"]')?.textContent).not.toContain("右岛意见");
      expect(harness.host.querySelector('[data-list="right"]')?.textContent).toContain("右岛意见");
      expect(harness.host.querySelector('[data-list="right"]')?.textContent).not.toContain("左岛意见");
    } finally {
      harness.destroy();
    }
  });
});
