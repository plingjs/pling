<script setup lang="ts">
/**
 * 案例 019：**变更证据**（S3）—— 每一次动作成功，都带回「执行前后差了什么」。
 *
 * 这一版**业务代码一行都没改**（018 原样，只把 localStorage 的 key 换成自己的）：变的是框架 —— 成功回执里多了 `changed`
 * （新增 / 删除 / 改了哪几行、顺序、动作与状态的变化），以及浮窗「最近操作」里那句「变更：…」。
 *
 * 为什么值得单独做一版：到 S2 为止，动作成功只回报「我调用了这个动作」，
 * 「页面真的变了吗」没人回答 —— 点了禁用按钮照样回 ok，改的若是没暴露的数据也看不出来。
 * 有了它，「执行成功但没效果」从不可判定变成**可判定**。
 *
 * 页面仍然只是一个标签（和 014 一样），外加右上角「演示控制台」的读数：
 *
 *     <TodoApp />
 *     <DemoConsole />                    ← 讲课用：模型看到的行数据 / 业务审计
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
      019：业务是纯 Vue + 本地 state，<strong>和 018 逐字节相同</strong>（只换了 localStorage 的 key）；这一版加的是框架能力 ——
      每次动作的成功回执里多一段 <code>changed</code>（执行前后差了什么），
      浮窗「最近操作」和右上角审计日志里都能看到它。找一条「本来就没效果的」动作试一下
      （比如页面已经在「全部」时点「切回全部」），会看到框架如实说「没有观察到变化」。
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
