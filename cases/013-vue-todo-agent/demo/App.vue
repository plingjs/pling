<script setup lang="ts">
/**
 * 案例 013：**最小闭环** —— 接入框架、给元素挂动作、聊天里完成连续操作。
 *
 * 左边是完全正常的 Todo 业务（7 个组件，逻辑一行没改，只是每个可操作元素多了一个 `v-tool`）；
 * 右边是问答入口。这个文件是业务侧的**全部接线**，就四件小事：
 *   1. 拿到 pageelf 实例（`main.ts` 里装到 app 上）
 *   2. 建一条「绑定了页面」的会话（`src/agent/session.ts`）
 *   3. 把会话事件流接到 `<AgentChat>`
 *   4. 可选：确认闸门开关
 */
import { computed, onUnmounted, ref, shallowRef } from "vue";
import type { PendingApproval, SessionEvent } from "@pageelf/agent";
import { AgentChat, usePageelf } from "@pageelf/vue";
import TodoApp from "../src/components/TodoApp.vue";
import { describeLimits } from "../agent.config";
import { createPageAgent } from "../src/agent/session";

const pageelf = usePageelf();

const events = shallowRef<SessionEvent[]>([]);
const pending = ref<PendingApproval | null>(null);
const running = ref(false);
/** 确认闸门默认关（演示时少点几下）；勾上就切回真闸门 */
const gateEnabled = ref(false);
/** telemetry 不是响应式的：靠这个计数把它接进 Vue 的依赖追踪 */
const tick = ref(0);

const agent = createPageAgent({
  registry: pageelf.registry,
  gate: () => gateEnabled.value,
  onEvent: (event) => {
    events.value = [...events.value, event];
    tick.value += 1;
  },
  onApproval: (next) => {
    pending.value = next;
  },
});

const usage = computed(() => {
  void tick.value;
  const data = agent.telemetry.summary();
  return `动作 ${data.toolCalls} 次 · 重试 ${data.retries} 次`;
});
const limitsHint = computed(() => `模型：${agent.model}\n${describeLimits(agent.limits)}`);

/** 此刻模型能看到多少个动作（页面一变它就变，不需要重新接线） */
const actionCount = ref(pageelf.registry.snapshot().actions.length);
const offChange = pageelf.registry.onChange(() => {
  actionCount.value = pageelf.registry.snapshot().actions.length;
});
onUnmounted(offChange);

async function send(text: string): Promise<void> {
  if (!text.trim() || running.value || !agent.readiness.ready) return;
  running.value = true;
  try {
    await agent.session.send(text);
  } finally {
    running.value = false;
  }
}

/** 试一句：点一下等于把这句话发给模型。都是「一句话要多步」或「不该动手」的例子 */
const QUICK_TASKS = [
  "把「给猫买猫粮」标记为完成，然后新增一条「周五团建」",
  "把已完成的待办都清掉",
  "现在还有哪几条没完成？",
] as const;
</script>

<template>
  <main class="layout">
    <div>
      <TodoApp />
      <p class="note">
        左边是普通 Vue 业务：7 个组件只多了一个 <code>v-tool</code> 属性，逻辑一行没改。
        右边聊天里说一句话，模型通过那些动作真的去改左边 —— 变化会实时出现在列表上。
      </p>
    </div>

    <aside class="agent-col">
      <div class="bar">
        <strong class="badge" :title="limitsHint">{{ agent.model }}</strong>
        <span class="count">模型此刻可见 {{ actionCount }} 个动作</span>
        <label class="gate">
          <input v-model="gateEnabled" type="checkbox" />
          确认闸门
        </label>
        <span class="stats">{{ usage }}</span>
      </div>

      <p v-if="!agent.readiness.ready" class="not-ready">{{ agent.readiness.hint }}</p>

      <div class="quick">
        <span>试一句：</span>
        <button
          v-for="task in QUICK_TASKS"
          :key="task"
          type="button"
          :disabled="running || !agent.readiness.ready"
          @click="send(task)"
        >
          {{ task }}
        </button>
      </div>

      <!-- 问答入口来自框架：它不认识 Todo，只渲染事件流与确认闸门 -->
      <AgentChat
        class="chat"
        title="让 agent 操作这个页面"
        placeholder="说一句要做什么，比如：把给猫买猫粮标记成完成"
        :events="events"
        :running="running"
        :pending="pending"
        @send="send"
        @reply="(decision) => agent.approvals.reply(decision)"
        @stop="() => agent.session.cancel()"
      />
    </aside>
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #0f172a;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  max-width: 1200px;
  margin: 0 auto;
  padding: 32px 20px;
}
.note {
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.7;
}
.note code {
  color: #64748b;
}
/* 面板不参与文档高度：固定视口高度 + 自己滚动（见 006 的踩坑记录） */
.agent-col {
  position: sticky;
  top: 32px;
  height: calc(100vh - 64px);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}
.bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  font-size: 12px;
}
.badge {
  padding: 3px 8px;
  border-radius: 999px;
  background: #e0e7ff;
  color: #3730a3;
  font-weight: 600;
}
.count,
.stats {
  color: #64748b;
}
.stats {
  margin-left: auto;
}
.gate {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  color: #475569;
  cursor: pointer;
}
.not-ready {
  margin: 0;
  padding: 8px 10px;
  border: 1px solid #fed7aa;
  border-radius: 8px;
  background: #fff7ed;
  color: #9a3412;
  font-size: 12px;
}
.quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 12px;
  color: #64748b;
}
.quick button {
  padding: 4px 8px;
  border: 1px solid #cbd5e1;
  border-radius: 999px;
  background: #fff;
  color: #334155;
  font-size: 12px;
  cursor: pointer;
}
.quick button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.chat {
  flex: 1;
  min-height: 0;
}
</style>
