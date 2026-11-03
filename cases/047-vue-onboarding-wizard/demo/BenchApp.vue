<script setup lang="ts">
/**
 * 047 DOM arm 的基准页。
 *
 * 只挂业务页和页面侧真人确认，不挂 AgentDock、脚本模型、MCP 桥或演示控制台。
 * DOM harness 仍然只能通过可见角色 / 文本 / 占位符操作页面；确认也必须点页面上的按钮。
 */
import { onMounted, onUnmounted, ref } from "vue";
import type { ConfirmRequest } from "@plingjs/core";
import OnboardingWizard from "../src/components/OnboardingWizard.vue";
import ExternalApprovalPanel from "./components/ExternalApprovalPanel.vue";
import { createExternalApproval } from "./surface/approval";

const params = new URLSearchParams(location.search);
const requestedTimeout = Number(params.get("approvalTimeout"));
const timeoutMs = Number.isFinite(requestedTimeout) && requestedTimeout > 0 ? requestedTimeout : 5_000;

const approval = createExternalApproval({ timeoutMs });
const externalApprovalRequest = approval.current;
const approvalPrompts = ref(0);
const root = ref<HTMLElement | null>(null);
const replayed = new WeakSet<HTMLButtonElement>();
const offApproval = approval.subscribe((request) => {
  if (request) approvalPrompts.value += 1;
});

function normalizedText(element: Element): string {
  return (element.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** 只有业务明确要求确认的两个写操作进入页面侧确认队列。 */
function confirmRequestFor(button: HTMLButtonElement): ConfirmRequest | null {
  const label = normalizedText(button);
  if (label === "确认提交") {
    return {
      id: "review_confirm",
      kind: "danger",
      approval: "ask-always",
      description: "确认提交供应商入驻申请",
      args: {},
    };
  }
  if (label === "撤回申请") {
    return {
      id: "withdraw_application",
      kind: "danger",
      approval: "ask-always",
      description: "撤回入驻申请并恢复为草稿",
      args: {},
    };
  }
  return null;
}

async function intercept(event: MouseEvent): Promise<void> {
  const button = event.target instanceof Element ? event.target.closest("button") : null;
  if (!(button instanceof HTMLButtonElement)) return;
  if (button.closest('[data-testid="external-approval"]')) return;
  if (replayed.has(button)) {
    replayed.delete(button);
    return;
  }

  const request = confirmRequestFor(button);
  if (!request) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  const approved = await approval.confirm(request);
  if (!approved) return;
  replayed.add(button);
  button.click();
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
      <strong>047 · DOM arm 基准页</strong>
      <span>只有业务页与页面侧确认；没有 AgentDock、MCP 桥或演示控制台。</span>
      <span class="bench__count">页面侧确认 {{ approvalPrompts }} 次</span>
    </header>

    <div data-testid="business-page">
      <OnboardingWizard />
    </div>
    <ExternalApprovalPanel :request="externalApprovalRequest" @decide="approval.decide" />
  </div>
</template>

<style>
body {
  margin: 0;
  background: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
}
.bench {
  max-width: 1040px;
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
