<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import { createPolicy } from "../core/policy";
import { createRuntime } from "../core/runtime";
import type { Primitive } from "../core/types";
import { usePageelf } from "../tool/directive";

const pageelf = usePageelf();
const runtime = createRuntime({
  registry: pageelf.registry,
  policy: createPolicy(async () => true), // 演示面板：自动批准
  llm: async () => ({ content: "" }),
});

const version = ref(0);
const refresh = (): void => {
  version.value += 1;
};
let off: (() => void) | null = null;
onMounted(() => {
  refresh();
  off = pageelf.registry.onChange(refresh);
});
onUnmounted(() => off?.());

const snapshot = computed(() => {
  void version.value;
  return pageelf.registry.snapshot();
});

const values = reactive<Record<string, string>>({});
const results = reactive<Record<string, string>>({});
const composeResult = ref("");

function argsFor(id: string, primitive: Primitive): Record<string, unknown> {
  if (primitive === "type") return { text: values[id] ?? "" };
  if (primitive === "select") return { value: values[id] ?? "" };
  if (primitive === "press") return { key: values[id] || "Enter" };
  return {};
}

async function run(id: string, primitive: Primitive): Promise<void> {
  results[id] = JSON.stringify(await runtime.execute(id, JSON.stringify(argsFor(id, primitive))));
}

/** 输入序列：type 只是第一步，必须再 press(Enter) 才真正搜索 */
async function composeSearch(): Promise<void> {
  await runtime.execute("search_query", JSON.stringify({ text: "SO-1024" }));
  composeResult.value = JSON.stringify(await runtime.execute("search_enter", JSON.stringify({ key: "Enter" })));
}

/** 元素级组合：审批当前作用域里的第一条订单 */
async function composeApproveFirst(): Promise<void> {
  const first = snapshot.value.actions.find((action) => action.id.startsWith("approve@"));
  composeResult.value = first
    ? JSON.stringify(await runtime.execute(first.id, "{}"))
    : "当前作用域内没有可审批的订单";
}
</script>

<template>
  <section class="panel">
    <h2>工具面板（自动收集）</h2>
    <p class="stats">
      已声明可用动作 <strong>{{ snapshot.total }}</strong> 个 → 作用域裁剪后暴露
      <strong>{{ snapshot.actions.length }}</strong> 个
      <span class="hint">（行内动作只暴露当前页的）</span>
    </p>

    <div class="compose">
      <strong>组合示例：</strong>
      <button type="button" @click="composeSearch">输入关键词 → 回车搜索</button>
      <button type="button" @click="composeApproveFirst">审批当前页第一条订单</button>
      <code v-if="composeResult">{{ composeResult }}</code>
    </div>

    <div v-for="action in snapshot.actions" :key="action.id" class="tool">
      <div class="head">
        <code>{{ action.id }}</code>
        <span class="badge kind" :class="action.kind">{{ action.kind }}</span>
        <span class="badge fidelity" :class="action.fidelity">{{ action.fidelity }}</span>
        <span class="desc">{{ action.description }}</span>
      </div>
      <div class="body">
        <input
          v-if="action.primitive === 'type' || action.primitive === 'select' || action.primitive === 'press'"
          v-model="values[action.id]"
          :placeholder="action.primitive === 'press' ? 'Enter' : '参数值'"
        />
        <button type="button" @click="run(action.id, action.primitive)">运行</button>
        <code v-if="results[action.id]" class="result">{{ results[action.id] }}</code>
      </div>
    </div>
  </section>
</template>

<style scoped>
.stats {
  color: #333;
}
.hint {
  color: #888;
}
.compose {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  padding: 8px;
  background: #f6f8fa;
  border-radius: 6px;
  margin-bottom: 12px;
}
.tool {
  border: 1px solid #ddd;
  border-radius: 6px;
  padding: 8px 12px;
  margin-bottom: 8px;
}
.head {
  display: flex;
  gap: 6px;
  align-items: baseline;
}
.desc {
  flex: 1;
  color: #444;
}
.badge {
  font-size: 11px;
  border-radius: 4px;
  padding: 0 6px;
  color: #fff;
}
.kind {
  background: #607d8b;
}
.kind.read {
  background: #2e7d32;
}
.kind.danger {
  background: #c62828;
}
.fidelity.high {
  background: #1565c0;
}
.fidelity.low {
  background: #ef6c00;
}
.body {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 6px;
}
.result {
  color: #555;
  font-size: 12px;
}
</style>
