import { afterEach, describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { createPling } from "@plingjs/vue";
import OnboardingWizard from "../src/components/OnboardingWizard.vue";
import { createExternalApproval } from "../demo/surface/approval";
import { installOnboardingSurface } from "../demo/surface/install";
import { createSurfaceClient } from "../demo/surface/protocol";
import { createMemoryTransportPair } from "../demo/surface/transport";

interface Harness {
  client: ReturnType<typeof createSurfaceClient>;
  approval: ReturnType<typeof createExternalApproval>;
  pi: ReturnType<typeof createPling>;
  cleanup: () => void;
}

function setup(): Harness {
  const pi = createPling({ onWarn: () => {} });
  const wrapper = mount(OnboardingWizard, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  const approval = createExternalApproval();
  const [page, agent] = createMemoryTransportPair();
  const bridge = installOnboardingSurface({ registry: pi.registry, approval, transport: page });
  const client = createSurfaceClient({ transport: agent, timeoutMs: 3_000 });
  return {
    client,
    approval,
    pi,
    cleanup: () => {
      client.close();
      bridge.close();
      approval.close();
      wrapper.unmount();
    },
  };
}

let active: Harness | null = null;
afterEach(() => {
  active?.cleanup();
  active = null;
});

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function invoke(id: string, input: Record<string, unknown> = {}) {
  const result = await active!.client.invoke(id, input);
  await tick();
  return result;
}

async function waitFor<T>(read: () => T | null | undefined, timeoutMs = 10_000): Promise<T> {
  const startedAt = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - startedAt > timeoutMs) throw new Error("等待条件超时");
    await tick();
  }
}

describe("case047：外部 Surface 能力面", () => {
  it("describe 暴露向导动作；异步行业选项以 record 模板出现", async () => {
    active = setup();
    const first = await active.client.describe();
    expect(first.capabilities.map((item) => item.id)).toEqual(
      expect.arrayContaining(["company_name", "industry_open", "employee_count", "tab_history"]),
    );
    expect(first.context.unavailable.find((item) => item.id === "step_next")?.reason).toContain("先填写企业名称");
    expect(first.capabilities.some((item) => item.id.startsWith("choose_industry"))).toBe(false);

    await invoke("industry_open");
    const second = await active.client.describe();
    const choose = second.capabilities.find((item) => item.id.startsWith("choose_industry"));
    expect(choose).toMatchObject({ record: { param: "record" } });
    expect(choose?.record?.total).toBeGreaterThanOrEqual(5);
    expect(second.context.records.some((record) => record.id === "manufacturing")).toBe(true);
  });

  it("Surface 能完成整个申请；提交前必须经过页面侧确认", async () => {
    active = setup();
    await invoke("company_name", { text: "北京晨光科技有限公司" });
    await invoke("industry_open");
    await invoke("choose_industry@industry", { record: "manufacturing" });
    await invoke("employee_count", { text: "120" });
    await invoke("step_next");

    await invoke("contact_name", { text: "王小明" });
    await invoke("contact_email", { text: "xiaoming.wang@example.com" });
    await invoke("contact_phone", { text: "13800001234" });
    await invoke("step_next");

    await invoke("upload_license", { filename: "license-2026.pdf" });
    await invoke("upload_authorization", { filename: "authorization-2026.pdf" });
    await invoke("open_review");

    const pending = active.client.invoke("review_confirm");
    await waitFor(() => active!.approval.current.value);
    active.approval.decide(true);
    await pending;
    await tick();

    const final = await active.client.describe();
    expect((final.context.state.application as Record<string, unknown>).status).toBe("submitted");
  });

  it("非法行业 record 在协议边界 fail-closed，不修改当前选择", async () => {
    active = setup();
    await invoke("industry_open");
    await expect(
      active.client.invoke("choose_industry@industry", { record: "not-a-real-industry" }),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    const state = active.pi.registry.snapshot().state.application as Record<string, unknown>;
    expect(state.industryId).toBeNull();
  });
});
