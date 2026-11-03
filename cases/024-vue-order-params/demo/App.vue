<script setup lang="ts">
/**
 * 案例 024：**参数的语义**（S6b-1）—— 在 023 的复合动作之上，让参数自己说清「允许填什么」。
 *
 * 页面在 023 的订单后台上加了两个字段（状态 / 回款日），业务侧多了**一条流程声明**：
 *
 *     v-tool="[fillNote, deleteOrder, updateOrder]"     // src/components/OrderAdmin.vue
 *
 * `update_order`（10 步，write）的四个参数分别演示四种约束：
 *   · `orderId`：动态选项（当前列表里真有哪些订单）+ 正则；
 *   · `status` ：静态值域（pending / approved / rejected）；
 *   · `due`    ：日期格式（YYYY-MM-DD）；
 *   · `note`   ：长度上限（20 字）。
 *
 * 它要证的事：
 *   1. **约束进模型可见的 schema**：四种约束都变成 `enum` / `pattern` / `format` / `maxLength`。
 *   2. **动态选项会自己刷新**：删掉一条订单，`orderId` 的选项和 `scroll_orders` 的上界一起变。
 *   3. **校验在页面操作之前**：非法值直接 `INVALID_PARAMS`，弹窗不打开、搜索框不变、业务数据不动。
 *   4. **流程仍然是一次业务操作**：正确值只发 1 次 `update_order`，10/10 步，一次确认、一份证据。
 *
 * 这个文件是业务侧接线的**全部内容**，而且它只是一个标签：
 *
 *     <AgentDock :quick="任务" :llm="脚本模型" :gate="…" :config="…" @event="审计" />
 *
 * 会话、事件流、确认面板、上下文水位、「最近操作」页签都在浮窗里（框架自己管）。
 * 右上角的「演示控制台」是**讲课用的读数**（含「页面此刻在动吗」），不是产品界面。
 * 模型：`.env.local` 里配了 `VITE_AGENT_*` 就用真模型（真模型看的是同一份清单，
 * 「流程: 10 步」这个标签就是给它看的）；没配就用自带的脚本模型（不联网、不花钱）。
 */
import { ref } from "vue";
import { AgentDock, usePling } from "@plingjs/vue";
import type { SessionEvent } from "@plingjs/agent";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { recordActivity } from "../src/data/activity";
import DemoConsole from "./DemoConsole.vue";
import { pacing } from "./pacing";
import { createScriptedLlm, tasks } from "./scripted-llm";

const pi = usePling();

/** 确认闸门：默认关掉，方便先把闭环跑顺；打开后写动作会停下等你点按钮（danger 永远只批本次）。 */
const gateEnabled = ref(false);

// 真模型（`.env.local` 里的 VITE_AGENT_*）配了就用它；测试从应用级注入了 llm 也尊重它。
const env = import.meta.env as Record<string, string | undefined>;
const injected = Boolean(pi.agent?.llm);
const useRealModel = !injected && pacing.preferRealModel && Boolean(env.VITE_AGENT_BASE_URL && env.VITE_AGENT_MODEL);

/**
 * 脚本模型（不联网）：决策全部来自记录 —— 见 `scripted-llm.ts` 里每条任务的说明。
 * 只有「没配真模型、也没人从应用级注入」时才用它；否则会把真模型（或测试注入的那份）顶掉。
 * `minActionIntervalMs` 是两步之间的最小间隔 —— 脚本跑得比人快太多，
 * 同一批里的动作只隔一帧，弹窗会「唰」地开完又关，人看不清发生了什么。
 */
const ownDemoModel = !injected && !useRealModel;
const scripted = ownDemoModel
  ? createScriptedLlm({
      // 脚本模型的「眼睛」：状态 + 行数据（真模型看的是框架拼进 <page_data> 的同一份）
      read: () => (pi.registry.snapshot().state.list ?? {}) as Record<string, unknown>,
      readRecords: () => pi.registry.snapshot().records,
      stepDelayMs: pacing.stepDelayMs,
    })
  : undefined;
const config = ownDemoModel
  ? { model: "脚本演示（不联网）", minActionIntervalMs: pacing.minActionIntervalMs }
  : undefined;

/**
 * 快捷任务看模式：脚本模型的标签同时是「关键词匹配用的标签」，
 * 里面带着「（对照）」「（一条流程）」这类**讲课用的括号** —— 发给真模型会很奇怪。
 * 真模型看的是同一件事的自然语言说法。
 */
const REAL_MODEL_QUICK = [
  "把 SO-1002 改成已通过，回款日 2026-11-30，备注「催款」",
  "把 SO-1002 的备注改成「约吃饭」",
  "删除 SO-1001",
  "把订单按金额从低到高排序",
  "只看待审批的订单",
  "滚到下面，审批最后一条",
];
const quick = ownDemoModel ? tasks.map((task) => task.label) : REAL_MODEL_QUICK;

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
    <OrderAdmin />

    <!-- 讲课用的读数：模型此刻看到什么、哪些动作存在但不可用、业务自己的审计。删掉不影响业务。 -->
    <DemoConsole v-model:gate-enabled="gateEnabled" />

    <!--
      问答入口：一个标签接完。浮窗里两个页签 —— 对话（默认）与最近操作。
      业务不需要认识会话、事件流、确认队列，也不需要自己写循环。
    -->
    <AgentDock
      title="让 agent 操作这个页面"
      :quick="quick"
      v-bind="{ ...(scripted ? { llm: scripted } : {}), ...(config ? { config } : {}) }"
      :gate="() => gateEnabled"
      @event="onEvent"
    />

    <p class="page__note">
      024：在 023 的两条流程之上，加了一条带约束的流程 <code>update_order</code>（状态 / 回款日 / 备注）。
      右栏控制台的 <b>带约束的参数</b> 就是模型看到的 schema：订单号是<b>动态选项</b>（当前真有哪些订单），
      状态只有三种，回款日必须是 <code>YYYY-MM-DD</code>，备注最多 20 字。
      让 agent 传一个不存在的订单号或错误日期，它会在<b>执行前</b>收到一条能自救的错误 —— 不会走到弹窗里才发现。
    </p>

  </main>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
  margin: 0;
}
.page {
  padding: 24px 380px 96px 24px;
}
.page__note {
  margin-top: 24px;
  color: #94a3b8;
  font-size: 12px;
  line-height: 1.7;
}
.page__note code {
  color: #64748b;
}
</style>
