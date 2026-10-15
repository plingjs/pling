<script setup lang="ts">
/**
 * 悬浮的问答入口：**一个标签接完**。
 *
 * 它是「接线 + 外壳」：注册表从 `usePageelf()` 拿，模型配置从应用级 setup
 * （`createPageelf({ agent })`）或 `.env.local` 拿，会话、事件流、确认闸门、
 * 限额水位全在这里自己管好 —— 业务组件只需要放一个 `<AgentDock />`。
 *
 * 两种用法：
 *   1. 傻瓜式：`<AgentDock />`，配置放 `.env.local`（`VITE_AGENT_*`）
 *   2. 显式：`<AgentDock :config="{ model: '...' }" :gate="() => true" />`，或整段在应用级给
 *      （`createPageelf({ agent: { llm, policy, onEvent } })`）—— 业务侧仍是一行。
 *
 * 想要完全自己控制 UI？用 `<AgentChat>`（纯展示）+ `createAgentRuntime()`，
 * 这个组件只是它上面的一层薄壳，不是必经之路。
 *
 * 注意（踩过的坑）：面板类 UI 必须 `position: fixed`。参与文档高度会让
 * 「滚动 → 内容变化 → 文档变高变矮 → scrollTop 被夹回」形成自咬回路。
 */
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from "vue";
import type { Llm, Registry } from "@pageelf/core";
import {
  compactAt,
  createAgentRuntime,
  describeLimits,
  resolveAgentConfig,
  type AgentConfigOverrides,
  type AgentRuntime,
  type PendingApproval,
  type SessionEvent,
} from "@pageelf/agent";
import { usePageelf } from "../directive";
import AgentChat from "./AgentChat.vue";

/** Vite 的 `import.meta.env`：没有它（webpack / Node）就是空对象，配置全走显式传的那份 */
function viteEnv(): Record<string, unknown> {
  const meta = import.meta as unknown as { env?: Record<string, unknown> };
  return meta.env ?? {};
}

const props = withDefaults(
  defineProps<{
    title?: string;
    placeholder?: string;
    emptyHint?: string;
    /** 推荐指令：面板上变成几个按钮，点一下等于把这句话发出去 */
    quick?: readonly string[];
    defaultOpen?: boolean;
    /** 覆盖模型配置（只写想改的字段；没写的从 .env.local 读） */
    config?: AgentConfigOverrides;
    /** 注入模型（测试 / 走自己的薄 Node 层 / 无网络的演示） */
    llm?: Llm;
    /** 确认闸门：写动作要人工确认；danger 永远只批本次 */
    gate?: () => boolean;
    /** 闸门初始开关（面板上还能随时切） */
    gateEnabled?: boolean;
    /** 注册表：一般不用传，自动用 app.use 装的那个 */
    registry?: Registry;
  }>(),
  {
    title: "页面助手",
    placeholder: "说一句你要做的事…",
    emptyHint: "agent 只会操作页面上已声明的元素；找不到时会先滚动探索，再动手。",
    quick: () => [],
    defaultOpen: false,
    gateEnabled: false,
  },
);

const emit = defineEmits<{ event: [event: SessionEvent]; open: [open: boolean] }>();

const pageelf = usePageelf();
const registry = computed(() => props.registry ?? pageelf.registry);

/**
 * 应用级 setup（`createPageelf({ agent })`）：优先级最低，组件 props 覆盖它；
 * 两处都没给就从 `.env.local` 读。这样「一行标签」和「显式配置」是同一条路。
 */
const setup = pageelf.agent ?? {};

const open = ref(props.defaultOpen);
const draft = ref("");
const running = ref(false);
const events = shallowRef<SessionEvent[]>([]);
const pending = ref<PendingApproval | null>(null);
/**
 * 确认闸门有两层：应用级（`createPageelf({ agent: { gate } })`）是**策略**，
 * 面板上的开关是**临时选择**。应用级开了就是开了 —— 面板只能看到它、不能关掉它
 * （否则一个复选框就能绕过策略）。
 */
const gateLocked = computed(() => setup.gate?.() ?? false);
const gateOn = ref(props.gateEnabled || gateLocked.value);
const notReady = ref("");
/** telemetry / history 不是响应式的：靠这个计数把它们接进依赖追踪 */
const tick = ref(0);
const transcript = ref<InstanceType<typeof AgentChat> | null>(null);

const runtime: AgentRuntime = createAgentRuntime({
  ...setup,
  config: resolveAgentConfig({
    env: viteEnv(),
    config: { ...(setup.config ?? {}), ...(props.config ?? {}) },
  }),
  ...(props.llm ?? setup.llm ? { llm: props.llm ?? setup.llm } : {}),
  registry: registry.value,
  gate: () => gateLocked.value || gateOn.value,
  onEvent: (event) => {
    events.value = [...events.value, event];
    tick.value += 1;
    emit("event", event);
  },
  onApproval: (request) => {
    pending.value = request;
    setup.onApproval?.(request);
  },
});

const limitsHint = computed(() => `模型：${runtime.model}\n${describeLimits(runtime.limits)}`);
const usedTokens = computed(() => {
  void tick.value;
  return runtime.session.loop.history.totalTokens();
});
const compactPoint = computed(() => compactAt(runtime.limits));
const summary = computed(() => {
  void tick.value;
  const data = runtime.telemetry.summary();
  const parts = [`上下文 ${usedTokens.value} / ${runtime.limits.contextTokens}（${compactPoint.value} 起压缩）`];
  if (data.llmCalls) parts.push(`${data.llmCalls} 次调用`, `重试 ${data.retries} 次`);
  return parts.join(" · ");
});

watch(
  () => events.value.length,
  async () => {
    await nextTick();
    // 用 scrollTop 而不是 scrollTo()：jsdom 里前者是安全可写的
    const el = transcript.value?.$el as HTMLElement | undefined;
    const box = el?.querySelector(".transcript") as HTMLElement | null;
    if (box) box.scrollTop = box.scrollHeight;
  },
);

function toggle(value?: boolean): void {
  open.value = value ?? !open.value;
  emit("open", open.value);
}

async function send(text: string): Promise<void> {
  const value = text.trim();
  if (!value || running.value) return;
  draft.value = "";

  notReady.value = "";
  if (!runtime.readiness.ready) {
    // 不静默失败：没配置就把「缺什么、怎么补」当成一条回复贴出来
    notReady.value = runtime.readiness.hint;
    events.value = [
      ...events.value,
      { type: "user", text: value },
      { type: "error", code: "NOT_CONFIGURED", message: runtime.readiness.hint },
    ];
    return;
  }

  running.value = true;
  try {
    await runtime.session.send(value);
  } finally {
    running.value = false;
  }
}

function clear(): void {
  runtime.session.reset();
  events.value = [];
  pending.value = null;
  notReady.value = "";
  tick.value = 0;
}

onUnmounted(() => {
  runtime.session.cancel();
});

defineExpose({ runtime, send });
</script>

<template>
  <div class="dock">
    <section v-if="open" class="dock__panel" aria-label="页面助手">
      <p v-if="notReady" class="dock__warn">{{ notReady }}</p>

      <div v-if="quick.length" class="dock__quick">
        <button v-for="task in quick" :key="task" type="button" :disabled="running" @click="send(task)">
          {{ task }}
        </button>
      </div>

      <AgentChat
        ref="transcript"
        class="dock__chat"
        :title="title"
        :placeholder="placeholder"
        :empty-hint="emptyHint"
        :events="events"
        :running="running"
        :pending="pending"
        @send="send"
        @reply="(decision) => runtime.approvals.reply(decision)"
        @stop="runtime.session.cancel()"
      >
        <template #actions>
          <span class="dock__model" :title="limitsHint">{{ runtime.model || "未配置模型" }}</span>
          <label
            class="dock__gate"
            :title="
              gateLocked
                ? '应用级已开启确认闸门：写动作要你点确认才执行（danger 永远只批本次）'
                : '打开后：写动作要你点确认才执行（danger 永远只批本次）'
            "
          >
            <input v-model="gateOn" type="checkbox" :disabled="gateLocked" />
            确认
          </label>
          <button type="button" class="dock__ghost" @click="clear">清空</button>
          <button type="button" class="dock__ghost" @click="toggle(false)">收起</button>
        </template>

        <template #footer>
          <p class="dock__usage">{{ summary }}</p>
        </template>
      </AgentChat>
    </section>

    <button type="button" class="dock__launcher" :class="{ 'is-open': open }" @click="toggle()">
      {{ open ? "收起助手" : "问助手" }}
      <span v-if="running" class="dock__dot" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.dock {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  font-size: 13px;
}
.dock__panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: min(400px, calc(100vw - 48px));
  max-height: min(600px, calc(100vh - 120px));
  padding: 12px;
  border: 1px solid #e3e8f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 18px 40px rgb(15 23 42 / 16%);
}
.dock__warn {
  margin: 0;
  padding: 8px 10px;
  border: 1px solid #fed7aa;
  border-radius: 8px;
  background: #fff7ed;
  color: #9a3412;
  font-size: 12px;
}
.dock__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.dock__quick button {
  padding: 3px 8px;
  border: 1px solid #cbd5e1;
  border-radius: 999px;
  background: #f8fafc;
  color: #334155;
  font-size: 12px;
  cursor: pointer;
}
.dock__quick button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.dock__chat {
  flex: 1;
  min-height: 0;
}
.dock__model {
  padding: 1px 6px;
  border-radius: 999px;
  background: #eef4ff;
  color: #2563eb;
  font-size: 11px;
  max-width: 150px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.dock__gate {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  color: #64748b;
  font-size: 11px;
  white-space: nowrap;
  cursor: pointer;
}
.dock__ghost {
  padding: 2px 4px;
  border: none;
  background: none;
  color: #64748b;
  font-size: 12px;
  cursor: pointer;
}
.dock__ghost:last-child {
  margin-left: auto;
}
.dock__usage {
  margin: 0;
  color: #94a3b8;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.dock__launcher {
  position: relative;
  padding: 10px 16px;
  border: 0;
  border-radius: 999px;
  background: #2563eb;
  color: #fff;
  font-size: 13px;
  box-shadow: 0 10px 24px rgb(37 99 235 / 32%);
  cursor: pointer;
}
.dock__launcher.is-open {
  background: #475569;
  box-shadow: none;
}
.dock__dot {
  position: absolute;
  top: 6px;
  right: 8px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #fbbf24;
  animation: dock-pulse 1s ease-in-out infinite;
}
@keyframes dock-pulse {
  50% {
    opacity: 0.3;
  }
}
</style>
