import { afterEach, describe, expect, it } from "vitest";
import { CONTACT_PHONE } from "../demo/scripted-llm";
import { fillToStep3, setup } from "./helpers";

let active: ReturnType<typeof setup> | null = null;
afterEach(() => {
  active?.wrapper.unmount();
  active = null;
});

describe("case047：状态暴露与敏感值", () => {
  it("只暴露对 agent 有意义的视图，手机号是代号而不是真值", async () => {
    active = setup();
    await fillToStep3(active.executor);
    const snapshot = active.pi.registry.snapshot();
    const state = snapshot.state.application as Record<string, unknown>;

    expect(state).toMatchObject({
      status: "draft",
      step: 3,
      industry: "制造业",
      companyReady: true,
      contactReady: true,
      materialsReady: true,
      canSubmit: true,
    });
    const contact = snapshot.state.contact as Record<string, unknown>;
    expect(String(contact.phone)).toMatch(/^\{\{p:[a-z0-9]+\}\}$/);
    expect(JSON.stringify(snapshot)).not.toContain(CONTACT_PHONE);
    const approval = snapshot.state.approval as Record<string, unknown>;
    expect(approval.order).toEqual(["finance", "legal", "owner"]);
  });

  it("审批链的记录字段让 agent 知道谁在第几位", async () => {
    active = setup();
    await fillToStep3(active.executor);
    const records = active.pi.registry.snapshot().records;
    const finance = records.find((record) => record.id === "finance");
    expect(finance?.fields).toMatchObject({ 姓名: "林财务", 角色: "财务审核" });
    expect(finance?.fields.顺序).toBe(1);
  });
});
