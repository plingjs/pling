<script setup lang="ts">
import { computed } from "vue";
import type { ExternalApprovalRequest } from "../surface/approval";

const props = defineProps<{ request: ExternalApprovalRequest | null }>();
defineEmits<{ decide: [approved: boolean | "always"] }>();

const pretty = (value: Record<string, unknown>): string => JSON.stringify(value, null, 2);
const deadline = computed(() =>
  props.request ? new Date(props.request.expiresAt).toLocaleTimeString("zh-CN", { hour12: false }) : "",
);
</script>

<template>
  <aside v-if="request" class="external-approval" role="alertdialog" aria-modal="true" data-testid="external-approval">
    <p class="external-approval__eyebrow">外部 Agent 请求确认</p>
    <h3>{{ request.description }}</h3>
    <code>{{ request.id }}</code>
    <pre v-if="Object.keys(request.args).length">{{ pretty(request.args) }}</pre>
    <p class="external-approval__deadline">请在 {{ deadline }} 前处理；超时会自动拒绝。</p>
    <p class="external-approval__hint">这是页面侧的确认，不是外部 Agent 自己点的“同意”。</p>
    <div class="external-approval__actions">
      <button type="button" data-testid="external-deny" @click="$emit('decide', false)">拒绝</button>
      <button
        v-if="request.approval === 'ask'"
        type="button"
        data-testid="external-always"
        @click="$emit('decide', 'always')"
      >
        本次会话内始终允许
      </button>
      <button type="button" class="primary" data-testid="external-allow" @click="$emit('decide', true)">允许本次</button>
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
