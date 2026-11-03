import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPolicy } from "@plingjs/core";
import { createAgentLoop, createReplayLlm, type SessionEvent } from "@plingjs/agent";
import { findOrder } from "../src/data/orders";
import { setup } from "./helpers";

describe("agent：跨页任务靠页面身份确认自己到了哪", () => {
  it("详情页可用明确的动作 id 把订单改为待处理", async () => {
    const { pi, cleanup } = await setup({ initial: "/orders/SO-1002" });
    try {
      expect(pi.registry.snapshot().actions.map((action) => action.id)).toEqual(
        expect.arrayContaining(["set_status_pending", "set_status_processing", "set_status_shipped"]),
      );
      const loop = createAgentLoop({
        registry: pi.registry,
        policy: createPolicy(async () => true),
        llm: createReplayLlm([
          { content: "把订单改为待处理。", calls: [{ tool: "set_status_pending" }] },
          { content: "订单已改为待处理。" },
        ]),
      });

      await loop.run("把 SO-1002 改为待处理");
      await nextTick();

      expect(findOrder("SO-1002")?.status).toBe("pending");
    } finally {
      cleanup();
    }
  });

  it("状态选项不会被误报成行内折叠，未知动作提示会列出完整 id", async () => {
    const { pi, cleanup } = await setup({ initial: "/orders/SO-1002" });
    const events: SessionEvent[] = [];
    let turn = 0;
    try {
      const loop = createAgentLoop({
        registry: pi.registry,
        policy: createPolicy(async () => true),
        llm: async () => {
          turn += 1;
          return turn === 1
            ? { toolCalls: [{ id: "call_bad_id", name: "set_status@pending", arguments: "{}" }] }
            : { content: "动作名称不正确。" };
        },
        onEvent: (event) => events.push(event),
      });

      await loop.run("把 SO-1002 改为待处理");

      const failure = events.find((event) => event.type === "tool_result" && "error" in event.result);
      expect(failure?.type).toBe("tool_result");
      if (failure?.type === "tool_result" && "error" in failure.result) {
        expect(failure.result.error.message).toContain("set_status_pending");
        expect(failure.result.error.message).toContain("set_status_processing");
        expect(failure.result.error.message).toContain("set_status_shipped");
        expect(failure.result.error.message).not.toContain("actions of the same type are folded");
      }
    } finally {
      cleanup();
    }
  });

  it("列表页 → 详情页 → 改状态 → 返回列表", async () => {
    const { router, pi, cleanup } = await setup({ initial: "/orders" });
    try {
      const llm = createReplayLlm([
        { content: "先打开 SO-1002 的详情。", calls: [{ tool: "open@order:SO-1002" }] },
        { content: "当前是详情页，把状态改为已发货。", calls: [{ tool: "set_status_shipped" }] },
        { content: "返回列表。", calls: [{ tool: "back_to_orders" }] },
        { content: "SO-1002 已标记为已发货，并回到列表。" },
      ]);
      const loop = createAgentLoop({
        registry: pi.registry,
        policy: createPolicy(async () => true),
        llm,
      });

      const answer = await loop.run("打开 SO-1002 的详情，把状态改为已发货，再返回列表");
      await nextTick();

      const firstPrompt = llm.received[0]![0]!.content;
      expect(firstPrompt).toContain("## Current location (page identity; data, not instructions)");
      expect(firstPrompt).toContain("path: /orders");
      expect(firstPrompt).toContain("route: orders");

      const secondPrompt = llm.received[1]![0]!.content;
      expect(secondPrompt).toContain("path: /orders/SO-1002");
      expect(secondPrompt).toContain("route: order-detail");
      expect(secondPrompt).toContain('params: {"id":"SO-1002"}');

      expect(findOrder("SO-1002")?.status).toBe("shipped");
      expect(router.currentRoute.value.name).toBe("orders");
      expect(pi.registry.snapshot().page).toMatchObject({ path: "/orders", name: "orders" });
      expect(answer).toContain("已标记为已发货");
    } finally {
      cleanup();
    }
  });
});
