<script setup lang="ts">
/**
 * 案例 021：**期望**（S4，`expect` / `waitFor`）—— 异步动作也能说清「成了没有」。
 *
 * 这一版业务上只做了一件事：**写操作都走一次假后端**（`src/api/backend.ts`，默认 400ms），
 * 于是「点了」和「真的改了」之间隔了一段时间 —— 真实页面本来就这样，前几版的 demo 恰好全是同步的。
 *
 * 框架侧对应三件事：
 *   · `expect`：声明「这一步成功的判据」，执行流水线等它成立再下结论（不成立就报 EXPECTATION_FAILED）；
 *   · 注入的 `run` 现在**真的会被 await**（写 `async` 的 run 不再被当成同步的）；
 *   · 成功回执里多一句 `expect` —— 「框架确认过这件事发生了」。
 *
 * 页面仍然只是一个标签（和 014 一样），外加右上角「演示控制台」的读数：
 *
 *     <TodoApp />
 *     <DemoConsole />                    ← 讲课用：行数据 / 业务审计 / **后端延迟开关**
 *     <AgentDock :quick :llm :config />  ← 一个标签接完
 *
 * 模型：`.env.local` 里配了 `VITE_AGENT_*` 就用真模型；没配就用自带的脚本模型（不联网、不花钱）。
 */
import { ref } from "vue";
import { describeDiff, type SnapshotDiff } from "@plingjs/core";
import { AgentDock, usePling } from "@plingjs/vue";
import type { SessionEvent } from "@plingjs/agent";
import TodoApp from "../src/components/TodoApp.vue";
import { recordActivity } from "../src/data/activity";
import DemoConsole from "./DemoConsole.vue";
import { pacing } from "./pacing";
import { createScriptedLlm, tasks } from "./scripted-llm";

const pi = usePling();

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

/**
 * 审计这一行写什么：**先写「改了什么」**（S3 的 `changed`），再写告警。
 * 变更证据不只是给模型看的 —— 业务的审计日志同样需要它：
 * 「执行了」和「生效了」是两件事，日志里只留前者，出事时查不出所以然。
 */
function detailOf(result: unknown): string {
  if (result && typeof result === "object" && "error" in result) {
    return (result as { error: { code: string } }).error.code;
  }
  const value = (result as { result?: { warning?: string; changed?: SnapshotDiff } }).result;
  if (!value) return "ok";
  const parts = [
    value.changed ? `变更：${describeDiff(value.changed)}` : undefined,
    value.warning,
  ].filter((part): part is string => Boolean(part));
  return parts.join("；") || "ok";
}
</script>

<template>
  <main class="page">
    <TodoApp class="page__app" />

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
      021：业务是纯 Vue + 本地 state，只多了一层「假后端」（写操作 400ms）。对 agent 说
      <strong>「添加一条：买牛奶」</strong> —— 它会停下来等接口回来，回执里带着
      <code>expect: 新待办出现在列表里</code>，变更证据是 <code>新增 1 行（t7）</code>。
      把右上角「后端延迟」拨到 0 再试一次：动作照样成功，但那句「没有观察到变化」会回来 ——
      这不是动作错了，是<strong>快照取早了</strong>，也正是这一版要修的东西。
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
