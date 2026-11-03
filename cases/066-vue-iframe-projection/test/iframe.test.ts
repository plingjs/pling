import { describe, expect, it } from "vitest";
import { createExecutor, createPolicy } from "@plingjs/core";
import { mountCase } from "./harness";

describe("066 · 同源 iframe 页面投影", () => {
  it("子页面动作进入父页面的 registry，并保留自己的 namespace 与区域", async () => {
    const harness = await mountCase();
    try {
      expect(harness.page.registry.snapshot().actions).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "page/submit", scope: "page/light" }),
        expect.objectContaining({ id: "frame/submit", scope: "frame/review" }),
      ]));
      expect(harness.page.registry.snapshot().actions.map((action) => action.id)).not.toContain("submit");
    } finally {
      harness.destroy();
    }
  });

  it("父页面执行器可以填写并提交 iframe 里的表单", async () => {
    const harness = await mountCase();
    try {
      const executor = createExecutor({
        registry: harness.page.registry,
        policy: createPolicy(async () => true),
      });

      const draftResult = await executor.execute("frame/draft", JSON.stringify({ text: "iframe 业务意见" }));
      const input = harness.frameBody.querySelector<HTMLInputElement>("input")!;
      expect(input.value).toBe("iframe 业务意见");
      const submitResult = await executor.execute("frame/submit", "{}");
      await harness.flush();

      expect(draftResult).toMatchObject({ result: { ok: true } });
      expect(submitResult).toMatchObject({ result: { ok: true } });
      expect(harness.frameBody.querySelector("[data-submitted]")?.textContent).toContain("iframe 业务意见");
      expect(harness.host.querySelector(".panel--parent [data-submitted]")).toBeNull();
    } finally {
      harness.destroy();
    }
  });

  it("iframe 内部的反馈仍归属本岛区域", async () => {
    const harness = await mountCase();
    try {
      harness.frameBody.querySelector<HTMLButtonElement>(".review__submit")?.click();
      await harness.flush();

      expect(harness.page.registry.snapshot().feedback).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "frame/required", scope: "frame/review" }),
      ]));
    } finally {
      harness.destroy();
    }
  });

  it("子页面不会覆盖父页面的页面身份", async () => {
    document.title = "父页面订单工作台";
    const harness = await mountCase();
    try {
      expect(harness.page.registry.snapshot().page).toMatchObject({ title: "父页面订单工作台" });
    } finally {
      harness.destroy();
      document.title = "";
    }
  });
});
