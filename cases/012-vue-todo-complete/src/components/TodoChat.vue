<script setup lang="ts">
/**
 * Todo 页面右下角的聊天入口。
 *
 * 它**不认识 Todo**：没有 props 传业务数据、没有 provide/inject、不碰 useTodos()。
 * 它只跟 agent 框架打交道 —— 一条会话、一个事件流。所以业务那 7 个组件一行没改。
 *
 * 注意（踩过的坑）：这类浮层必须 `position: fixed`。参与文档高度会让
 * 「滚动 → 内容变化 → 文档变高变矮 → scrollTop 被夹回」形成自咬回路。
 */
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import { toTranscriptLines, type SessionEvent, type TranscriptLine } from "@plingjs/agent";
import { compactAt, describeLimits } from "../../agent.config";
import { createChat, type Chat } from "../agent/chat";

const props = withDefaults(
  defineProps<{
    title?: string;
    defaultOpen?: boolean;
    /** 会话工厂：默认读 agent.config.ts 建真模型会话；测试注入假模型 */
    createSession?: (onEvent: (event: SessionEvent) => void) => Chat;
  }>(),
  { title: "Todo 助手", defaultOpen: false },
);

const open = ref(props.defaultOpen);
const draft = ref("");
const running = ref(false);
const events = shallowRef<SessionEvent[]>([]);
/** telemetry 是普通对象，不是响应式的：靠这个计数把它接进依赖追踪 */
const tick = ref(0);
const transcript = ref<HTMLElement | null>(null);

// 挂载时就建好会话：不联网、不花钱，但立刻能知道「配置齐不齐」，好在面板上提示。
const chat = (props.createSession ?? ((onEvent) => createChat({ onEvent })))((event) => {
  events.value = [...events.value, event];
  tick.value += 1;
});

const lines = computed(() => toTranscriptLines(events.value));
const usage = computed(() => {
  void tick.value;
  return chat.telemetry.summary();
});

/** 当前上下文填了多少（框架那边就是拿这个数判断要不要压缩），以及压缩水位 */
const usedTokens = computed(() => {
  void tick.value;
  return chat.session.loop.history.totalTokens();
});
const compactPoint = computed(() => compactAt(chat.limits));
const limitsHint = computed(() => `模型：${chat.model}\n${describeLimits(chat.limits)}`);

function textOf(line: TranscriptLine): string {
  if (line.kind === "call") return `${line.id} ${line.args}`;
  if (line.kind === "result") return `${line.id} → ${line.detail}`;
  return line.text;
}

watch(
  () => lines.value.length,
  async () => {
    await nextTick();
    // 用 scrollTop 而不是 scrollTo()：jsdom 里前者是安全可写的
    if (transcript.value) transcript.value.scrollTop = transcript.value.scrollHeight;
  },
);

async function submit(): Promise<void> {
  const text = draft.value.trim();
  if (!text || running.value) return;
  draft.value = "";

  if (!chat.readiness.ready) {
    // 不静默失败：没配置就把「缺什么、怎么补」当成回复贴出来
    events.value = [
      ...events.value,
      { type: "user", text },
      { type: "error", code: "NOT_CONFIGURED", message: chat.readiness.hint },
    ];
    return;
  }

  running.value = true;
  try {
    await chat.session.send(text);
  } finally {
    running.value = false;
  }
}

function clear(): void {
  chat.session.reset();
  events.value = [];
  tick.value = 0;
}
</script>

<template>
  <div class="chat-entry">
    <section v-if="open" class="chat-entry__panel" aria-label="聊天">
      <header class="chat-entry__head">
        <strong>{{ title }}</strong>
        <span class="chat-entry__model" :title="limitsHint">{{ chat.model }}</span>
        <button type="button" class="chat-entry__ghost" @click="clear">清空</button>
        <button type="button" class="chat-entry__ghost" @click="open = false">收起</button>
      </header>

      <p v-if="!chat.readiness.ready" class="chat-entry__warn">{{ chat.readiness.hint }}</p>

      <div ref="transcript" class="chat-entry__transcript">
        <p v-if="!lines.length" class="line line--empty">
          还没有对话。可以试着问：「我有哪几件没做完？」「帮我按优先级排个序。」
        </p>
        <p
          v-for="(line, index) in lines"
          :key="index"
          class="line"
          :class="[`line--${line.kind}`, { 'line--streaming': line.streaming }]"
        >
          {{ textOf(line) }}
        </p>
      </div>

      <p class="chat-entry__usage">
        上下文 {{ usedTokens }} / {{ chat.limits.contextTokens }}（{{ compactPoint }} 起压缩）
        <template v-if="usage.llmCalls">· {{ usage.llmCalls }} 次调用 · 重试 {{ usage.retries }} 次</template>
      </p>

      <form class="chat-entry__composer" @submit.prevent="submit">
        <input
          v-model="draft"
          class="chat-entry__input"
          type="text"
          :placeholder="chat.readiness.ready ? '说点什么…' : '未配置模型（见 .env.example）'"
          :disabled="running"
        />
        <button v-if="running" type="button" class="chat-entry__stop" @click="chat.session.cancel()">停止</button>
        <button v-else type="submit" class="chat-entry__send" :disabled="!draft.trim()">发送</button>
      </form>
    </section>

    <button type="button" class="chat-entry__launcher" @click="open = !open">
      {{ open ? "收起聊天" : "聊两句" }}
    </button>
  </div>
</template>

<style scoped>
.chat-entry {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  font-size: 13px;
}
.chat-entry__panel {
  display: flex;
  flex-direction: column;
  width: min(380px, calc(100vw - 48px));
  max-height: min(560px, calc(100vh - 120px));
  border: 1px solid #e3e8f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 18px 40px rgb(15 23 42 / 16%);
  overflow: hidden;
}
.chat-entry__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid #eef2f7;
}
.chat-entry__model {
  padding: 1px 6px;
  border-radius: 999px;
  background: #eef4ff;
  color: #2563eb;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 140px;
}
.chat-entry__ghost {
  border: none;
  background: none;
  color: #64748b;
  font-size: 12px;
  cursor: pointer;
  padding: 2px 4px;
}
.chat-entry__ghost:last-child {
  margin-left: auto;
}
.chat-entry__warn {
  margin: 0;
  padding: 8px 12px;
  background: #fff8e6;
  border-bottom: 1px solid #fde9b8;
  color: #8a6100;
  font-size: 12px;
  line-height: 1.5;
}
.chat-entry__transcript {
  flex: 1 1 auto;
  min-height: 120px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
}
.line {
  margin: 0;
  padding: 6px 10px;
  border-radius: 8px;
  max-width: 88%;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.5;
}
.line--empty {
  max-width: 100%;
  color: #94a3b8;
  background: #f8fafc;
}
.line--user {
  align-self: flex-end;
  background: #2563eb;
  color: #fff;
}
.line--assistant,
.line--final {
  align-self: flex-start;
  background: #f1f5f9;
}
.line--notice,
.line--cancelled {
  align-self: flex-start;
  background: #fffdf3;
  color: #795548;
  font-size: 12px;
}
.line--error {
  align-self: flex-start;
  max-width: 100%;
  background: #fff5f5;
  color: #b71c1c;
  font-size: 12px;
}
/* 还在生成：行尾一个闪的光标，让人看得出「没卡住」 */
.line--streaming::after {
  content: "▍";
  margin-left: 2px;
  animation: chat-caret 1s steps(2, start) infinite;
}
@keyframes chat-caret {
  to {
    visibility: hidden;
  }
}
.line--call,
.line--result {
  align-self: flex-start;
  max-width: 100%;
  background: #f8fafc;
  color: #475569;
  font-family: ui-monospace, monospace;
  font-size: 12px;
}
.chat-entry__usage {
  margin: 0;
  padding: 0 12px 6px;
  color: #94a3b8;
  font-size: 11px;
}
.chat-entry__composer {
  display: flex;
  gap: 6px;
  padding: 10px 12px;
  border-top: 1px solid #eef2f7;
}
.chat-entry__input {
  flex: 1;
  min-width: 0;
  padding: 6px 8px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  font: inherit;
}
.chat-entry__send,
.chat-entry__stop {
  padding: 6px 12px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: #2563eb;
  color: #fff;
  font: inherit;
  cursor: pointer;
}
.chat-entry__send:disabled {
  background: #cbd5e1;
  cursor: not-allowed;
}
.chat-entry__stop {
  background: #b91c1c;
}
.chat-entry__launcher {
  padding: 8px 16px;
  border: none;
  border-radius: 999px;
  background: #0f172a;
  color: #fff;
  font: inherit;
  cursor: pointer;
  box-shadow: 0 10px 24px rgb(15 23 42 / 24%);
}
</style>
