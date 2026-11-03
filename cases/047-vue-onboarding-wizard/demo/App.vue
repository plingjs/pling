<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { AgentDock, usePling } from "@plingjs/vue";
import OnboardingWizard from "../src/components/OnboardingWizard.vue";
import { resetHistory } from "../src/data/history";
import DemoConsole from "./DemoConsole.vue";
import ExternalApprovalPanel from "./components/ExternalApprovalPanel.vue";
import { pacing } from "./pacing";
import { createScriptedLlm, tasks } from "./scripted-llm";
import { createExternalApproval } from "./surface/approval";
import { installOnboardingSurface } from "./surface/install";
import { createWebSocketTransport, type BridgeConnectionState } from "./surface/ws-transport";

const pi = usePling();
const approvalTimeoutMs = Number(import.meta.env.VITE_PLING_APPROVAL_TIMEOUT_MS ?? 120_000);
const externalApproval = createExternalApproval({ timeoutMs: approvalTimeoutMs });
const externalApprovalRequest = externalApproval.current;
let surfaceBridge: { close: () => void } | null = null;

const bridgeTransport = createWebSocketTransport({
  url: import.meta.env.VITE_PLING_BRIDGE_URL,
  token: import.meta.env.VITE_PLING_BRIDGE_TOKEN,
  app: "case047-onboarding",
  autoConnect: import.meta.env.MODE !== "test",
});
const bridgeState = bridgeTransport.state;
const bridgeEndpoint = bridgeTransport.url.replace(/\?.*$/, "");
const bridgeText = computed(() => {
  const labels: Record<BridgeConnectionState, string> = {
    disabled: "未连接",
    connecting: "正在连接",
    connected: "已连接",
    disconnected: "等待 MCP server",
  };
  return labels[bridgeState.value];
});

onMounted(async () => {
  await nextTick();
  surfaceBridge = installOnboardingSurface({
    registry: pi.registry,
    approval: externalApproval,
    transport: bridgeTransport,
  });
});
onUnmounted(() => {
  surfaceBridge?.close();
  bridgeTransport.close();
  externalApproval.close();
});

const gateEnabled = ref(false);
const scriptedLlm = createScriptedLlm({
  read: () => (pi.registry.snapshot().state.application ?? {}) as Record<string, unknown>,
  stepDelayMs: pacing.stepDelayMs,
});
const realModelReady = Boolean(import.meta.env.VITE_AGENT_BASE_URL && import.meta.env.VITE_AGENT_API_KEY);
const useRealModel = ref(false);
const config = computed(() =>
  useRealModel.value
    ? { defaultApproval: "danger" as const, minActionIntervalMs: pacing.minActionIntervalMs }
    : {
        defaultApproval: "danger" as const,
        model: "脚本演示（不联网）",
        minActionIntervalMs: pacing.minActionIntervalMs,
      },
);
const llm = computed(() => (useRealModel.value ? undefined : scriptedLlm));
</script>

<template>
  <main class="page">
    <section class="bridge" :data-state="bridgeState" aria-label="MCP 桥状态">
      <span class="bridge__dot" aria-hidden="true"></span>
      <strong>MCP 桥 · {{ bridgeText }}</strong>
      <code>{{ bridgeEndpoint }}</code>
      <span class="bridge__hint">保持本页打开；外部 Agent 通过 stdio MCP 连接</span>
    </section>

    <OnboardingWizard />

    <DemoConsole v-model:gate-enabled="gateEnabled" v-model:real-model="useRealModel" :real-model-ready="realModelReady" />

    <AgentDock
      :key="useRealModel ? 'real' : 'script'"
      title="让 agent 完成供应商入驻"
      :quick="tasks.map((task) => task.label)"
      :llm="llm"
      :config="config"
      :gate="() => gateEnabled"
    />

    <ExternalApprovalPanel :request="externalApprovalRequest" @decide="externalApproval.decide" />

    <p class="page__note">
      047 是第二个业务结构：分步向导、异步行业选项、文件上传、审批链拖拽与审核弹窗。
      同一份 <code>v-tool</code> / <code>v-record</code> / 状态视图同时服务页面内 Agent 和外部 Surface Agent。
    </p>
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
}
.page {
  min-height: 100vh;
  padding: 24px 380px 120px 24px;
  box-sizing: border-box;
}
.bridge {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: baseline;
  width: fit-content;
  margin: 0 auto 16px;
  padding: 10px 14px;
  border: 1px solid #7dd3fc;
  border-radius: 10px;
  background: #f0f9ff;
  color: #0369a1;
  font-size: 13px;
  font-weight: 600;
}
.bridge[data-state="connected"] {
  border-color: #86efac;
  background: #f0fdf4;
  color: #166534;
}
.bridge[data-state="disconnected"] {
  border-color: #fde68a;
  background: #fffbeb;
  color: #92400e;
}
.bridge__dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: currentcolor;
  box-shadow: 0 0 0 4px rgb(14 165 233 / 12%);
}
.bridge__hint,
.bridge code {
  color: #64748b;
  font-size: 11px;
  font-weight: 400;
}
.page__note {
  max-width: 900px;
  margin: 24px auto 0;
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.7;
}
@media (max-width: 1100px) {
  .page {
    padding-right: 24px;
  }
}
</style>
