<script setup lang="ts">
/**
 * 通用调试面板：把「模型此刻看到的快照」渲染成人能看的东西。
 *
 * 分层要求：这个组件属于**框架**，不允许 import 任何业务模块。
 * 业务侧需要额外的东西（自定义组合按钮、审计日志），用 props / 插槽接进来：
 *   · event @executed  —— 每次执行后抛出，业务可据此记审计日志
 *   · slot #compose    —— 业务自定义的组合示例，通过插槽参数拿到 execute / snapshot
 */
import { computed, onMounted, onUnmounted, reactive, ref } from "vue";
import { createPolicy, createRuntime, type Policy, type Primitive, type Snapshot } from "@pageelf/core";
import { usePageelf } from "../directive";
import type { ExecutedEvent } from "../panel";

const props = withDefaults(
  defineProps<{
    title?: string;
    /** 权限决策：默认自动批准一切（只适合调试面板） */
    policy?: Policy;
  }>(),
  { title: "agent 面板（自动收集）" },
);

const emit = defineEmits<{ executed: [ExecutedEvent] }>();

const pageelf = usePageelf();
const runtime = createRuntime({
  registry: pageelf.registry,
  policy: props.policy ?? createPolicy(async () => true),
  llm: async () => ({ content: "" }),
});

const version = ref(0);
let off: (() => void) | null = null;
onMounted(() => {
  version.value += 1;
  off = pageelf.registry.onChange(() => {
    version.value += 1;
  });
});
onUnmounted(() => off?.());

const snapshot = computed<Snapshot>(() => {
  void version.value;
  return pageelf.registry.snapshot();
});

const values = reactive<Record<string, string>>({});
const results = reactive<Record<string, string>>({});

function argsFor(id: string, primitive: Primitive): Record<string, unknown> {
  if (primitive === "type") return { text: values[id] ?? "" };
  if (primitive === "select") return { value: values[id] ?? "" };
  if (primitive === "press") return { key: values[id] || "Enter" };
  return {};
}

/** 面板自己的执行入口；也通过 #compose 插槽暴露给业务侧复用 */
async function execute(id: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const out = await runtime.execute(id, JSON.stringify(args));
  const event = toEvent(id, out);
  emit("executed", event);
  return out;
}

function toEvent(id: string, out: unknown): ExecutedEvent {
  const ok = !(out && typeof out === "object" && "error" in out);
  if (ok) {
    const result = (out as { result?: { warning?: string } }).result;
    return { id, ok, detail: result?.warning ?? "ok", result: out };
  }
  return { id, ok, detail: (out as { error: { code: string } }).error.code, result: out };
}

async function run(id: string, primitive: Primitive): Promise<void> {
  const out = await execute(id, argsFor(id, primitive));
  results[id] = JSON.stringify(out);
}
</script>

<template>
  <section class="panel">
    <h2>{{ props.title }}</h2>
    <p class="stats">
      已声明可用动作 <strong>{{ snapshot.total }}</strong> 个 → 裁剪后暴露
      <strong>{{ snapshot.actions.length }}</strong> 个
      <span class="hint">（只暴露此刻在可视区内的元素）</span>
    </p>

    <div v-if="snapshot.scopes.length" class="scopes">
      <div v-for="scope in snapshot.scopes" :key="scope.id" class="scope" :class="{ more: scope.hasMore }">
        <strong>{{ scope.label ?? scope.id }}</strong>
        <code>{{ scope.id }}</code>
        <span>可见 {{ scope.visible }} / 共 {{ scope.total }}</span>
        <span v-if="scope.hasMore" class="more-tag">还有 {{ scope.total - scope.visible }} 项未展示</span>
        <span v-else class="done-tag">已全部展示</span>
        <span v-if="scope.explore.length" class="hint">探索：{{ scope.explore.join(" / ") }}</span>
      </div>
    </div>

    <!--
      记录（行数据）：`v-record` 声明过的行。
      没有声明时也给一句提示 —— 和状态一样，「告诉你缺什么」才是面板的一半价值。
    -->
    <div class="state">
      <strong>模型看到的行数据（记录）</strong>
      <div v-for="record in snapshot.records" :key="record.id" class="state-row">
        <code>{{ record.id }}</code>
        <span v-if="record.label" class="desc">{{ record.label }}</span>
        <code class="value">{{ JSON.stringify(record.fields) }}</code>
      </div>
      <span v-if="snapshot.recordsTotal > snapshot.records.length" class="hint">
        还有 {{ snapshot.recordsTotal - snapshot.records.length }} 条没有列出（超出上限或不在活跃区域）
      </span>
      <span v-if="!snapshot.recordsTotal" class="hint">
        还没有行数据：在 v-for 的那一行上加 v-record="row"，模型就能读到字段（而不只是行内动作）
      </span>
    </div>

    <!--
      状态暴露：让开发者看清「模型此刻还看到了什么」。
      没有 expose 任何东西时也给一句提示——面板的价值一半在于「告诉你缺什么」。
    -->
    <div class="state">
      <strong>模型看到的页面状态</strong>
      <div v-for="view in snapshot.stateViews" :key="view.key" class="state-row">
        <code>{{ view.key }}</code>
        <span v-if="view.description" class="desc">{{ view.description }}</span>
        <code class="value">{{ JSON.stringify(view.value) }}</code>
      </div>
      <span v-if="!snapshot.stateViews.length" class="hint">
        还没有暴露状态：在组件里用 useAgentState() 声明「对 agent 有意义的那几个值」
      </span>
    </div>

    <div class="compose">
      <slot name="compose" :execute="execute" :snapshot="snapshot" />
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
.scopes {
  margin-bottom: 12px;
}
.scope {
  display: flex;
  gap: 8px;
  align-items: baseline;
  flex-wrap: wrap;
  padding: 6px 8px;
  border-radius: 6px;
  background: #eef4fb;
  margin-bottom: 6px;
  font-size: 13px;
}
.scope.more {
  background: #fff4e5;
}
.more-tag {
  color: #b26a00;
}
.done-tag {
  color: #2e7d32;
}
.hint {
  color: #888;
}
.hint:empty {
  display: none;
}
.state {
  margin-bottom: 12px;
  font-size: 13px;
}
.state-row {
  display: flex;
  gap: 8px;
  align-items: baseline;
  flex-wrap: wrap;
  padding: 4px 8px;
}
.state-row .value {
  color: #0b5;
  word-break: break-all;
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
.compose:empty {
  display: none;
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
.fidelity.auto {
  background: #6a1b9a;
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
