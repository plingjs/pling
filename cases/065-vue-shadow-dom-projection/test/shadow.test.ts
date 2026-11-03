import { describe, expect, it } from "vitest";
import { createExecutor, createPolicy } from "@plingjs/core";
import { mountCase } from "./harness";

describe("065 · Shadow DOM 页面投影", () => {
  it("shadow 里的动作继承宿主 v-scope，并与主文档同名动作分开", async () => {
    const harness = await mountCase();
    try {
      const snapshot = harness.page.registry.snapshot();
      expect(snapshot.actions).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "page/draft", scope: "page/light" }),
        expect.objectContaining({ id: "page/submit", scope: "page/light" }),
        expect.objectContaining({ id: "shadow/draft", scope: "shadow/review" }),
        expect.objectContaining({ id: "shadow/submit", scope: "shadow/review" }),
      ]));
      expect(snapshot.actions.map((action) => action.id)).not.toContain("submit");
    } finally {
      harness.destroy();
    }
  });

  it("共享执行器可以填写并提交 shadow 里的表单", async () => {
    const harness = await mountCase();
    try {
      const executor = createExecutor({
        registry: harness.page.registry,
        policy: createPolicy(async () => true),
      });

      await executor.execute("shadow/draft", JSON.stringify({ text: "Shadow 业务意见" }));
      await executor.execute("shadow/submit", "{}");
      await harness.flush();

      const shadowForm = harness.shadowRoot.querySelector(".review") as HTMLElement | null;
      expect(shadowForm?.querySelector("[data-submitted]")?.textContent).toContain("Shadow 业务意见");
      expect(harness.host.querySelector(".panel--light [data-submitted]")).toBeNull();
    } finally {
      harness.destroy();
    }
  });

  it("shadow 里的反馈带本岛区域身份，不会与主文档同名反馈合并", async () => {
    const harness = await mountCase();
    try {
      const shadowSubmit = harness.shadowRoot.querySelector<HTMLButtonElement>(".review__submit");
      shadowSubmit?.click();
      await harness.flush();

      expect(harness.page.registry.snapshot().feedback).toEqual(expect.arrayContaining([
        expect.objectContaining({
          id: "shadow/required",
          message: "请先填写审核意见",
          scope: "shadow/review",
        }),
      ]));
    } finally {
      harness.destroy();
    }
  });

  it("指引目标也能穿过 shadow 边界执行存在感标记", async () => {
    const harness = await mountCase();
    try {
      expect(harness.page.registry.markGuideTarget("shadow/focus", "waiting")).toBe(true);
      expect(harness.page.registry.markGuideTarget("page/focus", "idle")).toBe(true);
      expect(harness.page.registry.markGuideTarget("focus", "idle")).toBe(false);
    } finally {
      harness.destroy();
    }
  });
});
