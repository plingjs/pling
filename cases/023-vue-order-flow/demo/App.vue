<script setup lang="ts">
/**
 * 案例 023：**复合动作**（S6a）—— 一次业务操作 = 对模型 1 个 tool，内部按顺序走 N 步。
 *
 * 页面还是 016 的订单后台（弹窗、层叠、记录、滚动都在），这一版业务侧只多了**一处声明**：
 *
 *     v-tool="[fillNote, deleteOrder]"     // src/components/OrderAdmin.vue
 *
 * 两条流程，都是「开发者写死顺序、框架负责执行」：
 *   · `fill_note`（8 步，write）：回到全量列表 → 搜索 → 开弹窗 → 填备注 → 保存 → 清掉搜索；
 *   · `delete_order`（6 步，danger）：同一套准备动作 + 删除 + 收尾。
 *
 * 它要证的事（对照着看最清楚）：
 *   1. **轮数**：浮窗里那条「（对照）一步步改备注：5 轮」是让 agent 自己拼，
 *      「一条流程」那条是同一个结果 —— 但只有 1 次工具调用（便宜、快、还不容易跑偏）。
 *   2. **一次业务操作一次账**：整条流程**只确认一次**（风险取步骤里最严的那一档）、
 *      **只取一份变更证据**（不是每步一份 diff）。
 *   3. **逐步解析**：弹窗里的两个按钮（`dialog_note` / `dialog_save`）在弹窗打开之前
 *      根本不存在 —— 一次性校验的写法写不出来，必须执行到那一步再解析。
 *   4. **失败要如实**：某一步失败时，错误信息说清「做到第几步、哪些已经生效」，
 *      而不是让模型从头再来一遍（前几步会重复生效）。
 *
 * 这个文件是业务侧接线的**全部内容**，而且它只是一个标签：
 *
 *     <AgentDock :quick="任务" :llm="脚本模型" :gate="…" :config="…" @event="审计" />
 *
 * 会话、事件流、确认面板、上下文水位、「最近操作」页签都在浮窗里（框架自己管）。
 * 右上角的「演示控制台」是**讲课用的读数**（含「页面此刻在动吗」），不是产品界面。
 * 模型：`.env.local` 里配了 `VITE_AGENT_*` 就用真模型（真模型看的是同一份清单，
 * 「流程: 8 步」这个标签就是给它看的）；没配就用自带的脚本模型（不联网、不花钱）。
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
      023：业务改动只有一处 —— section 上的 <code>v-tool="[fillNote, deleteOrder]"</code>（两条流程）。
      想看清「一次业务操作 = 1 个 tool」，把浮窗里这两条任务**各点一次**：
      <b>（对照）一步步改备注：5 轮</b> 与 <b>把 SO-1002 的备注改成「约吃饭」（一条流程）</b> ——
      结果一样，但后者的「最近操作」里只有<b>一行</b>（点开能看到它替你走的每一步），
      对话里也只会出现一次 <code>fill_note</code>；前者的「最近操作」是 5 行。
      右上角控制台那行 <b>复合动作</b> 就是模型此刻看到的清单标签（<code>流程: N 步</code>）。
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
