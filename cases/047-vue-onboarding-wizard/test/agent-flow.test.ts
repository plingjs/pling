import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPolicy } from "@plingjs/core";
import { createAgentLoop, createReplayLlm, type ReplayTurn } from "@plingjs/agent";
import { resetHistory } from "../src/data/history";
import { setup } from "./helpers";

let active: ReturnType<typeof setup> | null = null;
beforeEach(() => resetHistory());
afterEach(() => {
  active?.wrapper.unmount();
  active = null;
});

function loop(turns: readonly ReplayTurn[]) {
  return createAgentLoop({
    registry: active!.pi.registry,
    policy: createPolicy(async () => true),
    llm: createReplayLlm(turns),
  });
}

describe("case047：agent 通过声明层完成业务", () => {
  it("先填企业、再等异步选项加载、最后进入联系人", async () => {
    active = setup();
    const answer = await loop([
      {
        calls: [
          { tool: "company_name", args: { text: "北京晨光科技有限公司" } },
          { tool: "industry_open" },
        ],
      },
      {
        calls: [
          { tool: "choose_industry@industry:manufacturing" },
          { tool: "employee_count", args: { text: "120" } },
          { tool: "step_next" },
        ],
      },
      { content: "企业信息完成。" },
    ]).run("填写企业信息并选择制造业");

    expect(answer).toContain("企业信息完成");
    expect(active.wrapper.text()).toContain("联系人");
    const state = active.pi.registry.snapshot().state.application as Record<string, unknown>;
    expect(state.step).toBe(2);
    expect(state.industry).toBe("制造业");
  });

  it("一句任务走完三步、上传材料和提交确认，业务状态真的变了", async () => {
    active = setup();
    await loop([
      {
        calls: [
          { tool: "company_name", args: { text: "北京晨光科技有限公司" } },
          { tool: "industry_open" },
        ],
      },
      {
        calls: [
          { tool: "choose_industry@industry:manufacturing" },
          { tool: "employee_count", args: { text: "120" } },
          { tool: "step_next" },
        ],
      },
      {
        calls: [
          { tool: "contact_name", args: { text: "王小明" } },
          { tool: "contact_email", args: { text: "xiaoming.wang@example.com" } },
          { tool: "contact_phone", args: { text: "13800001234" } },
          { tool: "step_next" },
        ],
      },
      {
        calls: [
          { tool: "upload_license", args: { filename: "license-2026.pdf" } },
          { tool: "upload_authorization", args: { filename: "authorization-2026.pdf" } },
          { tool: "open_review" },
        ],
      },
      { calls: [{ tool: "review_confirm" }] },
      { content: "申请已提交。" },
    ]).run("自动完成整份供应商入驻申请");

    const state = active.pi.registry.snapshot().state.application as Record<string, unknown>;
    const documents = active.pi.registry.snapshot().state.documents as Record<string, unknown>;
    expect(state.status).toBe("submitted");
    expect(documents.license).toBe("license-2026.pdf");
    expect(documents.authorization).toBe("authorization-2026.pdf");
    expect(active.wrapper.text()).toContain("申请已提交，等待审批");
  }, 20_000);
});
