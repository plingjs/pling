<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { usePling } from "@plingjs/vue";
import { history } from "../src/data/history";

const props = defineProps<{
  gateEnabled: boolean;
  realModelReady: boolean;
  realModel: boolean;
}>();
const emit = defineEmits<{
  "update:gateEnabled": [enabled: boolean];
  "update:realModel": [enabled: boolean];
}>();

const pi = usePling();
const open = ref(false);
const tick = ref(0);
const off = pi.registry.onChange(() => {
  tick.value += 1;
});
onUnmounted(off);

const stateJson = computed(() => {
  void tick.value;
  return JSON.stringify(pi.registry.snapshot().state);
});
const unavailable = computed(() => {
  void tick.value;
  return pi.registry.snapshot().unavailable;
});
const records = computed(() => {
  void tick.value;
  return pi.registry.snapshot().records;
});
const recordsText = computed(() =>
  records.value
    .slice(0, 6)
    .map((record) => `${record.id}：${Object.entries(record.fields).map(([key, value]) => `${key}=${String(value)}`).join(" / ")}`)
    .join("；"),
);
const recentHistory = computed(() => history.slice(0, 6));
</script>

<template>
  <aside class="console" :class="{ 'is-open': open }" aria-label="演示控制台">
    <header class="console__bar">
      <strong>演示控制台</strong>
      <span>不是框架，也不是业务页面</span>
      <label>
        <input type="checkbox" :checked="props.gateEnabled" @change="emit('update:gateEnabled', ($event.target as HTMLInputElement).checked)" />
        确认闸门
      </label>
      <label v-if="props.realModelReady">
        <input type="checkbox" :checked="props.realModel" @change="emit('update:realModel', ($event.target as HTMLInputElement).checked)" />
        真模型
      </label>
      <button type="button" @click="open = !open">{{ open ? "收起" : "展开" }}</button>
    </header>
    <div v-if="open" class="console__body">
      <p><span>模型看到的状态</span><code>{{ stateJson }}</code></p>
      <p><span>记录</span><code v-if="recordsText">{{ recordsText }}</code><code v-else>（还没有记录）</code></p>
      <p><span>存在但不可用</span><code>{{ unavailable.length }} 个：{{ unavailable.map((item) => `${item.id}（${item.reason ?? "不可用"}）`).join("；") || "（没有）" }}</code></p>
      <p class="console__note">记录来自行业选项与审批链；它们就是折叠动作里 `record` 可以填的 id。</p>
      <h4>业务侧记录（{{ history.length }} 条）</h4>
      <ol>
        <li v-for="entry in recentHistory" :key="entry.seq"><time>{{ entry.at }}</time>{{ entry.text }}</li>
        <li v-if="recentHistory.length === 0">还没有操作。</li>
      </ol>
    </div>
  </aside>
</template>

<style scoped>
.console {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 30;
  width: 340px;
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  border: 1px solid #dbe4f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 10px 30px rgb(15 23 42 / 12%);
  color: #334155;
  font-size: 12px;
  overflow: hidden;
}
.console__bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
}
.console__bar span {
  color: #94a3b8;
  font-size: 10px;
}
.console__bar label {
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.console__bar button {
  margin-left: auto;
  padding: 4px 8px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #fff;
}
.console__body {
  overflow: auto;
  padding: 10px;
}
.console__body p {
  display: grid;
  gap: 3px;
  margin: 0 0 10px;
}
.console__body code {
  padding: 6px;
  border-radius: 6px;
  background: #f1f5f9;
  color: #0f172a;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.console__note {
  color: #94a3b8;
  line-height: 1.6;
}
.console__body h4 {
  margin: 4px 0 6px;
}
.console__body ol {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.console__body li {
  display: flex;
  gap: 6px;
  padding: 5px 6px;
  border-radius: 5px;
  background: #f8fafc;
}
.console__body time {
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}
</style>
