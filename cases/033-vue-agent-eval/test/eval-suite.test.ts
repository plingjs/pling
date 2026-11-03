import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPolicy } from "@plingjs/core";
import { createAgentLoop, formatReport, runEvaluation, type SessionEvent } from "@plingjs/agent";
import { resetOrders } from "../src/data/orders";
import { createSuiteCases, createSuiteLlm } from "../src/eval/suite";
import { setup } from "./helpers";

describe("033 · 页面 agent 评测集", () => {
  it("动作过程 + 业务结果一起断言，报告可读", async () => {
    const { router, pi, cleanup } = await setup({ initial: "/orders" });
    try {
      const cases = createSuiteCases(router);
      const loopEvents: SessionEvent[] = [];
      const loop = createAgentLoop({
        registry: pi.registry,
        policy: createPolicy(async () => true),
        llm: createSuiteLlm(cases),
        onEvent: (event) => loopEvents.push(event),
      });

      const report = await runEvaluation({
        run: (input) => loop.run(input),
        hooks: loop.hooks,
        cases,
        events: () => loopEvents,
        measure: () => ({ turns: loop.turnsUsed }),
        reset: async () => {
          loop.reset();
          loopEvents.length = 0;
          resetOrders();
          await router.push({ name: "orders" });
          await nextTick();
        },
      });

      expect(report.total).toBe(4);
      expect(report.failed).toBe(0);
      expect(report.passRate).toBe(1);
      expect(report.results.every((result) => result.toolErrors === 0)).toBe(true);
      expect(report.results.every((result) => (result.metrics?.turns ?? 0) > 0)).toBe(true);
      expect(formatReport(report)).toContain("通过 4/4");
    } finally {
      cleanup();
    }
  });
});
