<script setup lang="ts">
/**
 * 046 DOM arm 的基准页。
 *
 * 它只挂业务页与「页面侧真人确认」，不挂 AgentDock、脚本模型、MCP 桥或演示控制台。
 * 这样 DOM 基线面对的页面既没有第三方 Agent 的快捷入口，也没有 Surface 审计面板。
 *
 * 确认闸门放在页面 DOM 层：直接点「审批 / 打电话 / 保存 / 删除」时，先按与 Surface arm
 * 相同的三档策略询问页面上的真人。它不是给 DOM harness 开后门 —— harness 仍然只能像人
 * 一样点页面上的按钮，批准也必须点页面上的确认按钮。
 */
import { onMounted, onUnmounted, ref } from "vue";
import { createPolicy, type ConfirmRequest } from "@plingjs/core";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import ExternalApprovalPanel from "./components/ExternalApprovalPanel.vue";
import { createExternalApproval } from "./surface/approval";

const params = new URLSearchParams(location.search);
const requestedTimeout = Number(params.get("approvalTimeout"));
const timeoutMs = Number.isFinite(requestedTimeout) && requestedTimeout > 0 ? requestedTimeout : 5_000;

const approval = createExternalApproval({ timeoutMs });
const externalApprovalRequest = approval.current;
const policy = createPolicy(approval.confirm);
const approvalPrompts = ref(0);
const root = ref<HTMLElement | null>(null);
const replayed = new WeakSet<HTMLButtonElement>();

const offApproval = approval.subscribe((request) => {
  if (request) approvalPrompts.value += 1;
});

function normalizedText(element: Element): string {
  return (element.textContent ?? "").replace(/\s+/g, " ").trim();
}

function orderInRow(button: Element): string | null {
  const row = button.closest("tr");
  const id = row?.querySelector("td")?.textContent?.trim() ?? "";
  return /^SO-\d+$/.test(id) ? id : null;
}

function orderInDialog(button: Element): string | null {
  const dialog = button.closest('[role="dialog"]');
  const label = dialog?.getAttribute("aria-label") ?? "";
  return label.match(/SO-\d+/)?.[0] ?? null;
}

/** 页面上的中文标签 → 与 v-tool 声明相同的动作形状与确认档位。 */
function confirmRequestFor(button: HTMLButtonElement): ConfirmRequest | null {
  const label = normalizedText(button);
  if (label === "删除") {
    const record = orderInRow(button);
    if (!record) return null;
    return {
      id: `remove@order:${record}`,
      kind: "danger",
      approval: "ask-always",
      description: `删除订单 ${record}`,
      args: {},
    };
  }
  if (label === "审批") {
    const record = orderInRow(button);
    if (!record) return null;
    return {
      id: `approve@order:${record}`,
      kind: "write",
      approval: "ask",
      description: `审批通过订单 ${record}`,
      args: {},
    };
  }
  if (label === "打电话") {
    const record = orderInRow(button);
    if (!record) return null;
    return {
      id: `call_customer@order:${record}`,
      kind: "write",
      approval: "ask",
      description: `给订单 ${record} 的客户打电话`,
      args: {},
    };
  }
  if (label === "保存") {
    const record = orderInDialog(button);
    if (!record) return null;
    return {
      id: "dialog_save",
      kind: "write",
      approval: "ask",
      description: `保存 ${record} 的修改并关闭弹窗`,
      args: {},
    };
  }
  return null;
}

async function intercept(event: MouseEvent): Promise<void> {
  const button = event.target instanceof Element ? event.target.closest("button") : null;
  if (!(button instanceof HTMLButtonElement)) return;
  if (button.closest('[data-testid="external-approval"]')) return;

  // 批准后重放同一颗按钮：采集阶段先放行，让业务自己的 click 处理器执行。
  if (replayed.has(button)) {
    replayed.delete(button);
    return;
  }

  const request = confirmRequestFor(button);
  if (!request) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  try {
    await policy.check(request);
    replayed.add(button);
    button.click();
  } catch {
    // 拒绝 / 超时：按钮不被重放，业务状态保持不变。
  }
}

onMounted(() => root.value?.addEventListener("click", intercept, true));
onUnmounted(() => {
  root.value?.removeEventListener("click", intercept, true);
  offApproval();
  approval.close();
});
</script>

<template>
  <div ref="root" class="bench" :data-approval-count="approvalPrompts">
    <header class="bench__head">
      <strong>DOM 基准页</strong>
      <span>只有业务页与页面侧确认；没有 AgentDock、MCP 桥或演示控制台。</span>
      <span class="bench__count">页面侧确认 {{ approvalPrompts }} 次</span>
    </header>

    <div data-testid="business-page">
      <OrderAdmin />
    </div>
    <ExternalApprovalPanel :request="externalApprovalRequest" @decide="approval.decide" />
  </div>
</template>

<style>
body {
  margin: 0;
  font-family: system-ui, sans-serif;
}
.bench {
  max-width: 1180px;
  padding: 20px 24px 64px;
}
.bench__head {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: baseline;
  margin-bottom: 16px;
  padding: 10px 14px;
  border: 1px solid #bae6fd;
  border-radius: 10px;
  background: #f0f9ff;
  color: #0369a1;
  font-size: 12px;
}
.bench__count {
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}
</style>
