import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createPolicy, createRuntime } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import OrderIntake from "../src/components/OrderIntake.vue";

function setup() {
  const pi = createPling(undefined, { onWarn: () => {} });
  const wrapper = mount(OrderIntake, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const runtime = createRuntime({
    registry: pi.registry,
    policy: createPolicy(async () => true),
    llm: async () => ({ content: "" }),
  });
  return { pi, wrapper, runtime };
}

async function submit(runtime: ReturnType<typeof setup>["runtime"]): Promise<void> {
  await runtime.execute("order_submit", "{}");
  await nextTick();
}

beforeEach(() => {
  document.body.innerHTML = "";
});
afterEach(() => {
  document.body.innerHTML = "";
});

describe("新建订单：校验与反馈", () => {
  it("空表单提交：三条字段反馈，输入带 aria-invalid，业务没有新增", async () => {
    const { pi, wrapper, runtime } = setup();
    await submit(runtime);
    pi.feedback.sync();

    const feedback = pi.registry.snapshot().feedback;
    expect(feedback.map((item) => [item.field, item.message])).toEqual([
      ["customer", "客户不能为空"],
      ["amount", "金额必须大于 0"],
      ["due", "回款日必须是 YYYY-MM-DD 的真实日期"],
    ]);
    expect(wrapper.find("#customer").attributes("aria-invalid")).toBe("true");
    expect(pi.registry.snapshot().recordsTotal).toBe(0);
  });

  it("按字段补全并再次提交：订单创建，错误反馈消失、成功提示成为新的 status 反馈", async () => {
    const { pi, runtime } = setup();
    await submit(runtime);

    await runtime.execute("order_customer", JSON.stringify({ text: "华远科技" }));
    await runtime.execute("order_amount", JSON.stringify({ text: "3200" }));
    await runtime.execute("order_due", JSON.stringify({ text: "2099-12-31" }));
    await submit(runtime);
    pi.feedback.sync();

    const snapshot = pi.registry.snapshot();
    expect(snapshot.recordsTotal).toBe(1);
    expect(snapshot.records[0]).toMatchObject({
      id: "SO-2001",
      fields: { customer: "华远科技", amount: 3200, due: "2099-12-31" },
    });
    expect(snapshot.feedback.some((item) => item.message.includes("客户不能为空"))).toBe(false);
    expect(snapshot.feedback.some((item) => item.message === "订单 SO-2001 已创建" && item.severity === "info")).toBe(true);
  });

  it("非法日期 2026-02-30 被拒绝；日期早于今天也被拒绝", async () => {
    const { pi, runtime } = setup();
    await runtime.execute("order_customer", JSON.stringify({ text: "华远科技" }));
    await runtime.execute("order_amount", JSON.stringify({ text: "1" }));
    await runtime.execute("order_due", JSON.stringify({ text: "2026-02-30" }));
    await submit(runtime);
    pi.feedback.sync();
    expect(pi.registry.snapshot().feedback.map((item) => item.message)).toContain("回款日必须是 YYYY-MM-DD 的真实日期");

    await runtime.execute("order_due", JSON.stringify({ text: "2000-01-01" }));
    await submit(runtime);
    pi.feedback.sync();
    expect(pi.registry.snapshot().feedback.map((item) => item.message)).toContain("回款日不能早于今天");
  });

  it("状态暴露让模型看到当前值与错误，看到的是视图而不是整个组件", () => {
    const { pi } = setup();
    const state = pi.registry.snapshot().state.intake as Record<string, unknown>;
    expect(state).toMatchObject({ values: { customer: "", amount: "", due: "" }, orderCount: 0 });
    expect(state).toHaveProperty("errors");
  });
});
