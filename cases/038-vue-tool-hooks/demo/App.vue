<script setup lang="ts">
/**
 * 案例 038：应用级工具钩子（`HookRegistry`）—— 不改业务，也能接管 agent 的每一步。
 *
 * 业务页面沿用 037 的订单后台。这个案例新增的东西**只有 `demo/hooks.ts` 和
 * `main.ts` 里的一行**：删除前过风控、导出后补充审计字段。
 * `OrderAdmin.vue` 与下面这个 `<AgentDock />` 都没有出现 `hooks`。
 *
 * 业务侧接线仍然只是一个标签：
 *
 *     <AgentDock :quick="任务" :llm="脚本模型" :gate="…" :config="…" @event="审计" />
 *
 * 会话、事件流、确认面板、上下文水位、「最近操作」页签都在浮窗里（框架自己管）。
 * 右上角的「演示控制台」是**讲课用的读数**，不是产品界面（见 DemoConsole.vue 的说明）。
 * 脚本模型（replay）驱动，不联网、不花钱。层叠的取舍见 docs/TUTORIAL.md 与 docs/PERCEPTION-01.md。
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

/**
 * 模型配置。这个演示**不联网**：模型是注入的脚本模型，所以 `baseUrl` 不用给
 * （框架知道「注入了 llm 就没有连哪儿这回事」）。`minActionIntervalMs` 是两步之间的最小间隔 ——
 * 脚本模型跑得比人快太多，同一批里的动作只隔一帧，弹窗会「唰」地开完又关，人看不清发生了什么。
 */
const config = { model: "脚本演示（不联网）", minActionIntervalMs: pacing.minActionIntervalMs };

const llm = createScriptedLlm({
  // 脚本模型的「眼睛」：状态 + 行数据（真模型看的是框架拼进 <page_data> 的同一份）
  read: () => (pi.registry.snapshot().state.list ?? {}) as Record<string, unknown>,
  readRecords: () => pi.registry.snapshot().records,
  stepDelayMs: pacing.stepDelayMs,
});

/**
 * 业务侧审计：agent 做过的每一步都落到业务自己的日志里（框架不关心业务怎么记）。
 * 浮窗里的「最近操作」是**框架视角**（会话事件流）；这里是**业务视角**（要上报 / 落库就接这里）。
 */
function onEvent(event: SessionEvent): void {
  // 被钩子拦下的动作没有 tool_result（业务函数根本没执行），但它必须留下痕迹。
  if (event.type === "blocked") {
    recordActivity(event.id, false, `HOOK_BLOCKED：${event.reason}`);
    return;
  }
  if (event.type !== "tool_result") return;
  recordActivity(event.id, !("error" in event.result), detailOf(event.result));
}

function detailOf(result: unknown): string {
  if (result && typeof result === "object" && "error" in result) {
    return (result as { error: { code: string } }).error.code;
  }
  const value = (result as { result?: { warning?: string; data?: { audited?: boolean } } }).result;
  if (value?.data?.audited) return "audited（回执已由钩子补充）";
  return value?.warning ?? "ok";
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
      title="让 agent 操作这个页面（应用级钩子已接管）"
      :quick="tasks.map((task) => task.label)"
      :llm="llm"
      :config="config"
      :gate="() => gateEnabled"
      @event="onEvent"
    />

    <p class="page__note">
      038：删除会在执行前被应用级 <code>PreToolUse</code> 拦下，导出会在执行后由
      <code>PostToolUse</code> 补充审计字段。页面组件与 <code>&lt;AgentDock /&gt;</code>
      都没有改，钩子只在 <code>main.ts</code> 接线一次。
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
