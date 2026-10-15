<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import type { Registry } from "../core/registry";
import type { Runtime } from "../core/runtime";
import type { Primitive } from "../core/types";

const props = defineProps<{ registry: Registry; runtime: Runtime }>();

// 用 onChange 把非响应式的 registry 接到 Vue 响应式上
const version = ref(0);
let off: (() => void) | null = null;
onMounted(() => {
  version.value += 1;
  off = props.registry.onChange(() => {
    version.value += 1;
  });
});
onUnmounted(() => off?.());

const actions = computed(() => {
  void version.value;
  return props.registry.snapshot().actions;
});

const values = reactive<Record<string, string>>({});
const results = reactive<Record<string, string>>({});

function argsFor(id: string, primitive: Primitive): Record<string, unknown> {
  if (primitive === "type") return { text: values[id] ?? "" };
  if (primitive === "select") return { value: values[id] ?? "" };
  return {};
}

async function run(id: string, primitive: Primitive): Promise<void> {
  const out = await props.runtime.execute(id, JSON.stringify(argsFor(id, primitive)));
  results[id] = JSON.stringify(out);
}

/** 组合示例：两个元素级原子操作 = 一个业务流程 */
async function composeAdd(): Promise<void> {
  await props.runtime.execute("draft_input", JSON.stringify({ text: "买牛奶" }));
  results.compose = JSON.stringify(await props.runtime.execute("add_todo", "{}"));
}

async function composeClearCompleted(): Promise<void> {
  results.compose = JSON.stringify(await props.runtime.execute("clear_completed", "{}"));
}
</script>

<template>
  <section class="panel">
    <h2>工具面板（由 v-tool 声明自动生成）</h2>
    <p class="hint">工具不是手写的对照表，而是从页面上的 <code>v-tool</code> 自动收集来的。</p>

    <div class="compose">
      <strong>组合示例：</strong>
      <button type="button" @click="composeAdd">输入“买牛奶” → 点添加</button>
      <button type="button" @click="composeClearCompleted">清除已完成</button>
      <code v-if="results.compose">{{ results.compose }}</code>
    </div>

    <div v-for="action in actions" :key="action.id" class="tool">
      <div class="head">
        <code>{{ action.id }}</code>
        <span class="kind" :class="action.kind">{{ action.kind }}</span>
        <span class="desc">{{ action.description }}</span>
      </div>
      <div class="body">
        <input
          v-if="action.primitive === 'type' || action.primitive === 'select'"
          v-model="values[action.id]"
          placeholder="参数值"
        />
        <button type="button" @click="run(action.id, action.primitive)">运行</button>
        <code v-if="results[action.id]" class="result">{{ results[action.id] }}</code>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hint {
  color: #666;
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
  gap: 8px;
  align-items: baseline;
}
.desc {
  flex: 1;
  color: #444;
}
.kind {
  font-size: 11px;
  border-radius: 4px;
  padding: 0 6px;
  color: #fff;
  background: #607d8b;
}
.kind.read {
  background: #2e7d32;
}
.kind.danger {
  background: #c62828;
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
