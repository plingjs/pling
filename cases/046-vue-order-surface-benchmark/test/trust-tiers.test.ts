import { mount } from "@vue/test-utils";
import { createExecutor, createPolicy } from "@plingjs/core";
import { createPling } from "@plingjs/vue";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import ExternalApprovalPanel from "../demo/components/ExternalApprovalPanel.vue";
import { createExternalApproval } from "../demo/surface/approval";
import OrderAdmin from "../src/components/OrderAdmin.vue";

function setup() {
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { config: { defaultApproval: "kind" } } });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  return { pi, wrapper };
}

const approvalOf = (pi: ReturnType<typeof setup>["pi"], id: string) =>
  pi.registry.snapshot().actions.find((action) => action.id === id)?.approval;

describe("046 fixture：三档确认落在订单业务上", () => {
  it("搜索 / 筛选 / 排序不打断；审批、打电话问一次；删除每次问", () => {
    const { pi, wrapper } = setup();
    expect(approvalOf(pi, "search_query")).toBe("none");
    expect(approvalOf(pi, "set_status")).toBe("none");
    expect(approvalOf(pi, "toggle_sort")).toBe("none");
    expect(approvalOf(pi, "approve@order:SO-1001")).toBe("ask");
    expect(approvalOf(pi, "call_customer@order:SO-1038")).toBe("ask");
    expect(approvalOf(pi, "remove@order:SO-1005")).toBe("ask-always");
    wrapper.unmount();
  });

  it("打开编辑弹窗不打断，保存才问，取消不问", async () => {
    const { pi, wrapper } = setup();
    await wrapper.find('tr[data-order="SO-1002"] button:nth-of-type(1)').trigger("click");
    await nextTick();
    expect(approvalOf(pi, "dialog_note")).toBe("none");
    expect(approvalOf(pi, "dialog_save")).toBe("ask");
    expect(approvalOf(pi, "dialog_cancel")).toBe("none");
    wrapper.unmount();
  });

  it("ask-always 即使收到 always 也不记住，直接按拒绝返回", async () => {
    const { pi, wrapper } = setup();
    const approval = createExternalApproval();
    const executor = createExecutor({ registry: pi.registry, policy: createPolicy(approval.confirm) });

    const pending = executor.execute("remove@order:SO-1005", "{}");
    await nextTick();
    expect(approval.current.value).toMatchObject({ approval: "ask-always" });
    approval.decide("always");

    await expect(pending).resolves.toMatchObject({ error: { code: "PERMISSION_DENIED" } });
    expect(wrapper.find('tr[data-order="SO-1005"]').exists()).toBe(true);
    approval.close();
    wrapper.unmount();
  });

  it("确认面板只给 ask 档显示「本次会话内始终允许」", () => {
    const ask = mount(ExternalApprovalPanel, {
      props: {
        request: {
          id: "approve@order:SO-1001",
          kind: "write",
          approval: "ask",
          description: "审批订单",
          args: { record: "SO-1001" },
          requestedAt: Date.now(),
          expiresAt: Date.now() + 60_000,
        },
      },
    });
    expect(ask.find('[data-testid="external-always"]').exists()).toBe(true);
    ask.unmount();

    const always = mount(ExternalApprovalPanel, {
      props: {
        request: {
          id: "remove@order:SO-1005",
          kind: "danger",
          approval: "ask-always",
          description: "删除订单",
          args: { record: "SO-1005" },
          requestedAt: Date.now(),
          expiresAt: Date.now() + 60_000,
        },
      },
    });
    expect(always.find('[data-testid="external-always"]').exists()).toBe(false);
    always.unmount();
  });
});

