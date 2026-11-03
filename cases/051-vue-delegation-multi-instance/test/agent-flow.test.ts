import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPolicy } from "@plingjs/core";
import { createAgentLoop, createReplayLlm } from "@plingjs/agent";
import { setup } from "./helpers";

describe("051 · 业务页原有 Agent 连续操作不回归", () => {
  it("筛选 → 搜索 → 关闭：三步都走声明过的真实动作", async () => {
    const { pi, wrapper, cleanup } = setup();
    try {
      const llm = createReplayLlm([
        { content: "先筛选待处理工单。", calls: [{ tool: "filter_open" }] },
        {
          content: "再搜索“发票”。",
          calls: [{ tool: "search_tickets", args: { text: "发票" } }],
        },
        {
          content: "关闭匹配到的 T-1003。",
          calls: [{ tool: "close_ticket@ticket:T-1003" }],
        },
        { content: "已关闭工单 T-1003。" },
      ]);
      const loop = createAgentLoop({
        registry: pi.registry,
        policy: createPolicy(null),
        llm,
      });

      const answer = await loop.run("筛选待处理工单，搜索发票，再关闭 T-1003");
      await nextTick();

      const firstPrompt = llm.received[0]![0]!.content;
      expect(firstPrompt).toContain("search_tickets");
      expect(firstPrompt).toContain("close_ticket_ticket(record)");
      expect(firstPrompt).toContain("T-1003");
      expect(firstPrompt).not.toContain("export_tickets");
      expect(llm.toolsSeen[0]!.map((tool) => tool.function.name)).not.toContain("export_tickets");

      expect(wrapper.findAll("[data-ticket]")).toHaveLength(0);
      expect(wrapper.find(".empty").text()).toContain("没有匹配的工单");
      expect(answer).toContain("已关闭工单 T-1003");
    } finally {
      cleanup();
    }
  });
});
