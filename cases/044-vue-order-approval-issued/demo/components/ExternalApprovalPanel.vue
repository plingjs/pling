<script setup lang="ts">
import { computed } from "vue";
import type { ExternalApprovalPhase, ExternalApprovalRequest } from "../surface/approval";

const props = defineProps<{
  request: ExternalApprovalRequest | null;
  phase?: ExternalApprovalPhase;
  error?: string | null;
}>();
defineEmits<{ decide: [approved: boolean]; dismissError: [] }>();

const pretty = (value: Record<string, unknown>): string => JSON.stringify(value, null, 2);
const deadline = computed(() =>
  props.request
    ? new Date(props.request.challenge?.expiresAt ?? props.request.expiresAt).toLocaleTimeString("zh-CN", { hour12: false })
    : "",
);
</script>

<template>
  <aside
    v-if="request"
    class="external-approval"
    role="alertdialog"
    aria-modal="true"
    data-testid="external-approval"
  >
    <p class="external-approval__eyebrow">外部 Agent 请求确认</p>
    <h3>{{ request.description }}</h3>
    <code>{{ request.id }}</code>
    <p v-if="request.requestId" class="external-approval__binding">
      requestId: <code>{{ request.requestId }}</code>
      <template v-if="request.challenge"><br />challenge: <code data-testid="external-challenge">{{ request.challenge.challengeId }}</code></template>
      <template v-if="request.capability"><br />capability: <code>{{ request.capability }}</code></template>
      <template v-if="request.record"><br />record: <code>{{ request.record }}</code></template>
    </p>
    <pre v-if="Object.keys(request.wireArgs ?? request.args).length">{{ pretty(request.wireArgs ?? request.args) }}</pre>
    <p class="external-approval__deadline">请在 {{ deadline }} 前处理；超时会自动拒绝。</p>
    <p class="external-approval__hint">
      审批挑战由后端签发。点“允许本次”后还会向后端换取并消费一次性回执，成功才会执行。
    </p>
    <p v-if="phase === 'preparing'" class="external-approval__working">正在向后端申请审批挑战…</p>
    <p v-if="phase === 'authorizing'" class="external-approval__working">正在校验一次性回执…</p>
    <p v-if="error" class="external-approval__error">{{ error }}</p>
    <div class="external-approval__actions">
      <button
        type="button"
        data-testid="external-deny"
        :disabled="phase === 'preparing' || phase === 'authorizing'"
        @click="$emit('decide', false)"
      >
        拒绝
      </button>
      <button
        type="button"
        class="primary"
        data-testid="external-allow"
        :disabled="phase === 'preparing' || phase === 'authorizing'"
        @click="$emit('decide', true)"
      >
        {{ phase === "preparing" ? "申请中…" : phase === "authorizing" ? "校验中…" : "允许本次" }}
      </button>
    </div>
  </aside>

  <aside v-else-if="error" class="external-approval external-approval--error" role="status" data-testid="external-error">
    <p class="external-approval__eyebrow">审批未完成</p>
    <p class="external-approval__error">{{ error }}</p>
    <div class="external-approval__actions">
      <button type="button" @click="$emit('dismissError')">关闭</button>
    </div>
  </aside>
</template>

<style scoped>
.external-approval {
  position: fixed;
  right: 404px;
  bottom: 28px;
  z-index: 60;
  width: min(360px, calc(100vw - 32px));
  padding: 16px;
  border: 1px solid #bae6fd;
  border-radius: 14px;
  background: #f0f9ff;
  box-shadow: 0 16px 48px rgb(15 23 42 / 18%);
}
.external-approval__eyebrow {
  margin: 0 0 6px;
  color: #0369a1;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
}
h3 {
  margin: 0 0 6px;
  font-size: 15px;
}
code {
  color: #475569;
  font-size: 12px;
  word-break: break-all;
}
pre {
  max-height: 110px;
  overflow: auto;
  padding: 8px;
  border-radius: 8px;
  background: #e0f2fe;
  font-size: 11px;
}
.external-approval__hint {
  color: #64748b;
  font-size: 11px;
  line-height: 1.5;
}
.external-approval__deadline {
  margin: 8px 0 0;
  color: #b45309;
  font-size: 11px;
}
.external-approval__binding {
  margin: 8px 0;
  color: #475569;
  font-size: 11px;
  line-height: 1.7;
}
.external-approval__working {
  color: #0369a1;
  font-size: 12px;
  font-weight: 600;
}
.external-approval__error {
  margin: 8px 0;
  color: #b91c1c;
  font-size: 12px;
  line-height: 1.5;
}
.external-approval--error {
  border-color: #fecaca;
  background: #fef2f2;
}
.external-approval__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
button {
  padding: 7px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #334155;
  cursor: pointer;
}
button.primary {
  border-color: #0284c7;
  background: #0284c7;
  color: #fff;
}
</style>
