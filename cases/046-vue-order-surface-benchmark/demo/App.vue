<script setup lang="ts">
/**
 * 案例 046：进程外 Agent / MCP。
 *
 * 页面侧只多做两件小事：把现有 registry 接到本机 loopback 桥，并给需要确认的动作
 * 提供页面侧真人面板。Codex / Claude 通过 MCP 拿到 describe / invoke 契约，
 * 不是 DOM、store 或 Vue 实例。
 */
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { AgentDock, usePling } from "@plingjs/vue";
import type { SessionEvent } from "@plingjs/agent";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { recordActivity } from "../src/data/activity";
import DemoConsole from "./DemoConsole.vue";
import ExternalApprovalPanel from "./components/ExternalApprovalPanel.vue";
import { pacing } from "./pacing";
import { createScriptedLlm, tasks } from "./scripted-llm";
import { createExternalApproval } from "./surface/approval";
import { installOrderSurface } from "./surface/install";
import { createWebSocketTransport, type BridgeConnectionState } from "./surface/ws-transport";

const pi = usePling();
const approvalTimeoutMs = Number(import.meta.env.VITE_PLING_APPROVAL_TIMEOUT_MS ?? 120_000);
const externalApproval = createExternalApproval({ timeoutMs: approvalTimeoutMs });
const externalApprovalRequest = externalApproval.current;
let surfaceBridge: { close: () => void } | null = null;

// 测试里不建立真实 WebSocket；dev / 预览时页面会持续重连，直到 MCP server 启动。
const bridgeTransport = createWebSocketTransport({
  url: import.meta.env.VITE_PLING_BRIDGE_URL,
  token: import.meta.env.VITE_PLING_BRIDGE_TOKEN,
  app: "case046-benchmark",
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
  // 子组件先挂载并注册 v-tool / v-record；等一轮再投影，拿到的就是完整能力面。
  await nextTick();
  surfaceBridge = installOrderSurface({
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

/**
 * 确认闸门：基准默认开启；三档由动作声明决定，控制台只用于手动验收时临时关闭。
 * 单测里默认关闭：这些回归关心业务链路，三档本身由 trust-tiers / approval 用例单独钉住。
 */
const gateEnabled = ref(import.meta.env.MODE !== "test");

/**
 * 模型配置。这个演示**不联网**：模型是注入的脚本模型，所以 `baseUrl` 不用给
 * （框架知道「注入了 llm 就没有连哪儿这回事」）。`minActionIntervalMs` 是两步之间的最小间隔 ——
 * 脚本模型跑得比人快太多，同一批里的动作只隔一帧，弹窗会「唰」地开完又关，人看不清发生了什么。
 */
const scriptedLlm = createScriptedLlm({
  // 脚本模型的「眼睛」：状态 + 行数据（真模型看的是框架拼进 <page_data> 的同一份）
  read: () => (pi.registry.snapshot().state.list ?? {}) as Record<string, unknown>,
  readRecords: () => pi.registry.snapshot().records,
  stepDelayMs: pacing.stepDelayMs,
});

/**
 * 真模型开关：`.env.local` 里同时有地址和 key 才出现。
 *
 * 默认仍是脚本模型 —— 页面演示不联网、不花钱、每次一样。想看真模型怎么处理
 * `{{p:…}}` 代号，在右上角控制台勾上「真模型」即可（会重建 agent，开一段新会话）。
 */
const realModelReady = Boolean(
  import.meta.env.VITE_AGENT_BASE_URL && import.meta.env.VITE_AGENT_API_KEY,
);
const useRealModel = ref(false);

const config = computed(() =>
  useRealModel.value
    ? { defaultApproval: "kind" as const, minActionIntervalMs: pacing.minActionIntervalMs }
    : {
        defaultApproval: "kind" as const,
        model: "脚本演示（不联网）",
        minActionIntervalMs: pacing.minActionIntervalMs,
      },
);
const llm = computed(() => (useRealModel.value ? undefined : scriptedLlm));

/**
 * 业务侧审计：agent 做过的每一步都落到业务自己的日志里（框架不关心业务怎么记）。
 * 浮窗里的「最近操作」是**框架视角**（会话事件流）；这里是**业务视角**（要上报 / 落库就接这里）。
 */
function onEvent(event: SessionEvent): void {
  if (event.type !== "tool_result") return;
  recordActivity(event.id, !("error" in event.result), detailOf(event.result));
}

function detailOf(result: unknown): string {
  if (result && typeof result === "object" && "error" in result) {
    return (result as { error: { code: string } }).error.code;
  }
  return ((result as { result?: { warning?: string } }).result?.warning) ?? "ok";
}
</script>

<template>
  <main class="page">
    <section class="bridge" :data-state="bridgeState" aria-label="MCP 桥状态">
      <span class="bridge__dot" aria-hidden="true"></span>
      <strong>MCP 桥 · {{ bridgeText }}</strong>
      <code>{{ bridgeEndpoint }}</code>
      <span class="bridge__hint">保持本页打开；在 Codex / Claude 里通过 stdio MCP 连接</span>
    </section>

    <OrderAdmin />

    <!-- 讲课用的读数：模型此刻看到什么、哪些动作存在但不可用、业务自己的审计。删掉不影响业务。 -->
    <DemoConsole
      v-model:gate-enabled="gateEnabled"
      v-model:real-model="useRealModel"
      :real-model-ready="realModelReady"
    />

    <!--
      问答入口：一个标签接完。浮窗里两个页签 —— 对话（默认）与最近操作。
      业务不需要认识会话、事件流、确认队列，也不需要自己写循环。
    -->
    <AgentDock
      :key="useRealModel ? 'real' : 'script'"
      title="让 agent 操作这个页面"
      :quick="tasks.map((task) => task.label)"
      :llm="llm"
      :config="config"
      :gate="() => gateEnabled"
      @event="onEvent"
    />

    <!-- 外部 Agent 的写操作在这里停下，由页面侧真人决定；Agent 侧没有批准工具。 -->
    <ExternalApprovalPanel :request="externalApprovalRequest" @decide="externalApproval.decide" />

    <p class="page__note">
      046：同一份 <code>v-tool</code> / <code>v-record</code> / 状态视图，既服务页面里的
      <code>AgentDock</code>，也通过本机 WebSocket 与 MCP 服务进程外的 Codex / Claude。
      基准夹具对两个 arm 暴露同一组已声明能力；生产接入仍应使用 allowlist。
      外部 Agent 的写操作必须回到这个页面完成。
    </p>

  </main>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
  margin: 0;
}
.page {
  padding: 24px 380px 96px 24px;
}
.bridge {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: baseline;
  width: fit-content;
  margin-bottom: 16px;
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
.bridge__hint {
  color: #64748b;
  font-size: 11px;
  font-weight: 400;
}
.bridge code {
  color: #475569;
  font-size: 11px;
  font-weight: 400;
}
.page__note {
  margin-top: 24px;
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.7;
}
.page__note code {
  color: #64748b;
}
</style>
