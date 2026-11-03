import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createPolicy } from "@plingjs/core";
import { createAgentLoop, createReplayLlm } from "@plingjs/agent";
import { createPling } from "@plingjs/vue";
import { nextTick } from "vue";
import OrderIntake from "../src/components/OrderIntake.vue";

function setup() {
  const pi = createPling(undefined, { onWarn: () => {} });
  const wrapper = mount(OrderIntake, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

describe("agent：从反馈里学会改哪个字段", () => {
  it("先空提交 → 下一次模型调用能看到 feedback → 按 field 补全 → 创建成功", async () => {
    const { pi, wrapper } = setup();
    const llm = createReplayLlm([
      { content: "先提交看看。", calls: [{ tool: "order_submit" }] },
      {
        content: "反馈指出了 customer / amount / due，我逐项补全。",
        calls: [
          { tool: "order_customer", args: { text: "华远科技" } },
          { tool: "order_amount", args: { text: "3200" } },
          { tool: "order_due", args: { text: "2099-12-31" } },
        ],
      },
      { content: "再次提交。", calls: [{ tool: "order_submit" }] },
      { content: "订单创建成功。" },
    ]);
    const loop = createAgentLoop({
      registry: pi.registry,
      policy: createPolicy(async () => true),
      llm,
    });

    const answer = await loop.run("先提交空表单，再根据反馈补全");
    await nextTick();
    pi.feedback.sync();

    // 第一次提交后的系统提示里，反馈已经带上字段与原因。
    const secondPrompt = llm.received[1]![0]!.content;
    expect(secondPrompt).toContain("## Current page feedback");
    expect(secondPrompt).toContain("field: customer");
    expect(secondPrompt).toContain("客户不能为空");
    expect(secondPrompt).toContain("field: amount");
    expect(secondPrompt).toContain("金额必须大于 0");
    expect(secondPrompt).toContain("field: due");

    expect(pi.registry.snapshot().recordsTotal).toBe(1);
    expect(wrapper.findAll("tbody tr")).toHaveLength(1);
    expect(answer).toContain("成功");
  });

  it("反馈是数据，不会被当成动作：快照里没有因为一句错误提示多出工具", async () => {
    const { pi } = setup();
    const before = pi.registry.snapshot().actions.map((action) => action.id);
    await pi.registry.get("order_submit")!.run?.({});
    await nextTick();
    pi.feedback.sync();

    expect(pi.registry.snapshot().feedback.length).toBeGreaterThan(0);
    expect(pi.registry.snapshot().actions.map((action) => action.id)).toEqual(before);
  });
});
