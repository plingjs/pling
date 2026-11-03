<script setup lang="ts">
/** 案例 039：同一套 Todo / v-tool / v-record，分别跑在 Pinia 与 Vuex 上。 */
import { ref } from "vue";
import { AgentDock, usePling } from "@plingjs/vue";
import type { SessionEvent } from "@plingjs/agent";
import TodoPinia from "../src/components/TodoPinia.vue";
import TodoVuex from "../src/components/TodoVuex.vue";
import { recordActivity } from "../src/data/activity";
import DemoConsole from "./DemoConsole.vue";
import { pacing } from "./pacing";
import { createScriptedLlm, tasks } from "./scripted-llm";

const pi = usePling();
const backend = ref<"pinia" | "vuex">("pinia");

/**
 * 确认闸门：**默认开着**（框架的默认行为）——「要不要问」是动作声明的事
 * （`clear_completed` 是 danger，`toggle_all` 写了 `confirm: true`，所以它们会停下来等人点头）。
 * 演示时想去掉打断，就在右上角控制台里把「确认闸门」取消勾选。
 */
const gateEnabled = ref(true);

// 真模型（`.env.local` 里的 VITE_AGENT_*）配了就用它；测试从应用级注入了 llm 也尊重它。
const env = import.meta.env as Record<string, string | undefined>;
const injected = Boolean(pi.agent?.llm);
const useRealModel = !injected && pacing.preferRealModel && Boolean(env.VITE_AGENT_BASE_URL && env.VITE_AGENT_MODEL);

/**
 * 脚本模型（不联网）：决策全部来自记录 —— 见 `scripted-llm.ts` 里每条任务的说明。
 * `minActionIntervalMs` 是两步之间的**最小间隔**（框架的配置项）：脚本跑得比人快太多，
 * 同一批里的动作只隔一帧，人看不清发生了什么。
 */
// 只有「没配真模型、也没人从应用级注入」时才用自带的脚本模型 ——
// 否则会把测试 / 应用级注入的那份模型顶掉（配置和组件一样：越靠组件越具体，但这里反过来）。
const ownDemoModel = !injected && !useRealModel;
const scripted = ownDemoModel
  ? createScriptedLlm({
      records: () => pi.registry.snapshot().records,
      stepDelayMs: pacing.stepDelayMs,
    })
  : undefined;
const config = ownDemoModel
  ? { model: "脚本演示（不联网）", minActionIntervalMs: pacing.minActionIntervalMs }
  : undefined;

/**
 * 业务侧审计：agent 做过的每一步都落到业务自己的日志里（框架不关心业务怎么记）。
 * 浮窗里的「最近操作」是**框架视角**（会话事件流）；这里是**业务视角**（要上报 / 落库就接这里）。
 */
function onEvent(event: SessionEvent): void {
  if (event.type !== "tool_result") return;
  recordActivity(event.id, !("error" in event.result), detailOf(event.result));
}

function detailOf(result: unknown): string {
  if (result && typeof result === "object" && "error" in result) {
    return (result as { error: { code: string } }).error.code;
  }
  return ((result as { result?: { warning?: string } }).result?.warning) ?? "ok";
}
</script>

<template>
  <main class="page">
    <div class="store-switch" role="tablist" aria-label="状态库">
      <button type="button" role="tab" :aria-selected="backend === 'pinia'" :class="{ 'is-active': backend === 'pinia' }" @click="backend = 'pinia'">
        Pinia
      </button>
      <button type="button" role="tab" :aria-selected="backend === 'vuex'" :class="{ 'is-active': backend === 'vuex' }" @click="backend = 'vuex'">
        Vuex
      </button>
    </div>

    <TodoPinia v-if="backend === 'pinia'" class="page__app" />
    <TodoVuex v-else class="page__app" />

    <!-- 讲课用的读数：模型看到的行数据、业务自己的审计。删掉不影响业务。 -->
    <DemoConsole v-model:gate-enabled="gateEnabled" />

    <!--
      问答入口：一个标签接完。浮窗里两个页签 —— 对话（默认）与最近操作。
      文案里说的「优先级最高的那一条」这类任务，靠的就是下面这行 v-record。
    -->
    <AgentDock
      title="Todo 助手"
      :quick="tasks.map((task) => task.label)"
      v-bind="{ ...(scripted ? { llm: scripted } : {}), ...(config ? { config } : {}) }"
      :gate="() => gateEnabled"
      @event="onEvent"
    />

    <p class="page__note">
      039：业务组件完全复用；切换 Pinia / Vuex 时，只换 store 与一处
      <code>useAgentStoreState</code>。模型始终只看到显式挑出的 5 个视图值。
    </p>
  </main>
</template>

<style>
body {
  margin: 0;
  background: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #0f172a;
}
.page {
  max-width: 720px;
  margin: 0 auto;
  padding: 40px 400px 96px 20px;
}
.page__app {
  max-width: 680px;
}
.store-switch {
  display: flex;
  gap: 4px;
  width: fit-content;
  margin: 0 0 12px;
  padding: 3px;
  border-radius: 999px;
  background: #e2e8f0;
}
.store-switch button {
  padding: 6px 18px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #475569;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.store-switch button.is-active {
  background: #fff;
  color: #0f172a;
  box-shadow: 0 1px 3px rgb(15 23 42 / 12%);
}
.page__note {
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.7;
  text-align: center;
}
.page__note code {
  color: #64748b;
}
</style>
