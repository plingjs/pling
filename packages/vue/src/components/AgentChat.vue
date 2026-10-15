<script setup lang="ts">
/**
 * 问答入口（通用，来自框架，不含任何业务知识）。
 *
 * 这一版是**纯展示组件**：事件流、发送、确认回复都由外部（业务侧）接线。
 * 这样搭的好处是它同时适配两种拓扑：
 *   - 循环在浏览器（LocalSession）：业务把 session.events() 传进来，send 直接调 session.send
 *   - 循环在服务端（RemoteSession，M4）：业务把服务端推来的事件传进来，send 走 WebSocket
 * 组件本身完全不需要知道循环在哪。
 *
 * 注意（踩过的坑）：面板类 UI 不能参与文档高度，否则「滚动 → 内容变少 → 文档变矮 →
 * scrollTop 被夹回」会形成自咬回路。这里固定视口高度 + 自己滚动。
 */
import { computed, ref } from "vue";
import { toTranscriptLines, type PendingApproval, type SessionEvent } from "@pageelf/agent";

const props = withDefaults(
  defineProps<{
    title?: string;
    events?: readonly SessionEvent[];
    running?: boolean;
    /** 当前待确认的动作；danger 动作永远只能「批准本次」 */
    pending?: PendingApproval | null;
    placeholder?: string;
    emptyHint?: string;
  }>(),
  {
    title: "对话",
    events: () => [],
    running: false,
    pending: null,
    placeholder: "说一句你要做的事…",
    emptyHint: "agent 只会操作页面上已声明的元素；找不到时会先滚动探索，再动手。",
  },
);

const emit = defineEmits<{ send: [text: string]; reply: [decision: boolean | "always"]; stop: [] }>();

const draft = ref("");
const lines = computed(() => toTranscriptLines(props.events));

function submit(): void {
  const text = draft.value.trim();
  if (!text || props.running) return;
  draft.value = "";
  emit("send", text);
}
</script>

<template>
  <section class="chat">
    <header>
      <strong>{{ title }}</strong>
      <!-- 给外壳（如 <AgentDock>）放自己的控件：模型徽标、清空、收起… -->
      <slot name="actions" />
      <span v-if="running" class="running">运行中…</span>
      <button v-if="running" type="button" class="stop" @click="emit('stop')">停止</button>
    </header>

    <div class="transcript">
      <p v-if="!lines.length" class="empty">{{ emptyHint }}</p>
      <template v-for="(line, index) in lines" :key="index">
        <p v-if="line.kind === 'user'" class="line user">{{ line.text }}</p>
        <p v-else-if="line.kind === 'final'" class="line final">{{ line.text }}</p>
        <p v-else-if="line.kind === 'assistant'" class="line assistant">{{ line.text }}</p>
        <p v-else-if="line.kind === 'notice'" class="line notice">{{ line.text }}</p>
        <p v-else-if="line.kind === 'cancelled'" class="line notice">已取消</p>
        <p v-else-if="line.kind === 'error'" class="line error">{{ line.text }}</p>
        <p v-else-if="line.kind === 'call'" class="line call">
          <code>{{ line.id }}</code>
          <span class="args">{{ line.args }}</span>
        </p>
        <p v-else class="line result" :class="{ ok: line.ok }">
          <code>{{ line.id }}</code>
          <span>{{ line.detail }}</span>
        </p>
      </template>
    </div>

    <div v-if="pending" class="confirm" :class="{ danger: pending.request.kind === 'danger' }">
      <div class="ask">
        <strong>{{ pending.request.kind === "danger" ? "危险操作，需要你确认" : "需要你确认" }}</strong>
        <code>{{ pending.request.id }}</code>
        <span class="desc">{{ pending.request.description }}</span>
      </div>
      <div class="answers">
        <button type="button" @click="emit('reply', true)">批准本次</button>
        <button v-if="pending.request.kind !== 'danger'" type="button" @click="emit('reply', 'always')">
          本次会话内始终允许
        </button>
        <button type="button" class="reject" @click="emit('reply', false)">拒绝</button>
      </div>
    </div>

    <slot name="footer" />

    <form class="composer" @submit.prevent="submit">
      <input v-model="draft" :placeholder="placeholder" :disabled="running" />
      <button type="submit" :disabled="running || !draft.trim()">发送</button>
    </form>
  </section>
</template>

<style scoped>
.chat {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  min-height: 0;
  border: 1px solid #ddd;
  border-radius: 8px;
  padding: 12px;
  background: #fff;
  font-size: 13px;
}
header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid #eee;
}
header .running {
  color: #1565c0;
  font-size: 12px;
}
header .stop {
  margin-left: auto;
}
.transcript {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.line {
  margin: 0;
  padding: 6px 8px;
  border-radius: 6px;
  border-left: 3px solid #ddd;
  white-space: pre-wrap;
  word-break: break-word;
}
.line.user {
  border-color: #90caf9;
  background: #f3f8ff;
}
.line.assistant {
  border-color: #c5cae9;
}
.line.final {
  border-color: #66bb6a;
  background: #f1f8f2;
}
.line.notice {
  border-color: #ffe082;
  background: #fffdf3;
  color: #795548;
  font-size: 12px;
}
.line.error {
  border-color: #ef9a9a;
  background: #fff5f5;
  color: #b71c1c;
}
.line.call {
  border-color: #b0bec5;
  font-family: ui-monospace, monospace;
}
.line.result {
  border-color: #ef9a9a;
  font-family: ui-monospace, monospace;
  color: #b71c1c;
}
.line.result.ok {
  border-color: #a5d6a7;
  color: #2e7d32;
}
.args {
  color: #888;
  margin-left: 6px;
}
.empty {
  color: #888;
}
.confirm {
  border: 1px solid #ffe082;
  background: #fffdf3;
  border-radius: 6px;
  padding: 8px;
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.confirm.danger {
  border-color: #ef9a9a;
  background: #fff5f5;
}
.confirm .ask {
  display: flex;
  gap: 6px;
  align-items: center;
  flex-wrap: wrap;
}
.confirm .desc {
  color: #666;
}
.answers {
  margin-left: auto;
  display: flex;
  gap: 6px;
}
.answers .reject {
  color: #b71c1c;
}
.composer {
  display: flex;
  gap: 6px;
}
.composer input {
  flex: 1;
  padding: 6px 8px;
  border: 1px solid #ddd;
  border-radius: 6px;
}
</style>
