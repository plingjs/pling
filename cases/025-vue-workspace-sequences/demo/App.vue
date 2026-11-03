<script setup lang="ts">
/**
 * 案例 025：**单元素操作的序列化**（S6b-2）。
 *
 * 页面本身是一个工单工作台；业务侧只做两件事：
 *   1. 给元素写 `v-tool`（普通动作 + `steps` 流程）；
 *   2. 挂一个 `<AgentDock />`。
 *
 * 五类复杂控件都没有新的领域原语：
 *   · hover   → 新原语（浏览器交互）
 *   · 拖拽    → `select_ticket` + `drop_into_column`（人工拖拽与 agent 共用 moveTicket）
 *   · 日期    → open → 年 → 月 → 日 → confirm
 *   · 上传    → 业务注入 attach_file（不伪造 file input）
 *   · 图表    → 一条带参数的 select_chart_point + 打开明细
 */
import { ref } from "vue";
import { AgentDock, usePling } from "@plingjs/vue";
import type { SessionEvent } from "@plingjs/agent";
import Workspace from "../src/components/Workspace.vue";
import { recordActivity } from "../src/data/activity";
import DemoConsole from "./DemoConsole.vue";
import { pacing } from "./pacing";
import { createScriptedLlm, tasks } from "./scripted-llm";

const pi = usePling();
const gateEnabled = ref(false);

const env = import.meta.env as Record<string, string | undefined>;
const injected = Boolean(pi.agent?.llm);
const useRealModel = !injected && pacing.preferRealModel && Boolean(env.VITE_AGENT_BASE_URL && env.VITE_AGENT_MODEL);
const ownDemoModel = !injected && !useRealModel;

const scripted = ownDemoModel ? createScriptedLlm({ stepDelayMs: pacing.stepDelayMs }) : undefined;
const config = ownDemoModel
  ? { model: "脚本演示（不联网）", minActionIntervalMs: pacing.minActionIntervalMs }
  : undefined;

const REAL_MODEL_QUICK = [
  "把「导出报表字段缺失」移到处理中",
  "归档当前工单",
  "把回款日设为 2026-11-30",
  "上传附件 invoice.pdf",
  "查看 10 月的金额明细",
  "打印当前工单的发票",
];
const quick = ownDemoModel ? tasks.map((task) => task.label) : REAL_MODEL_QUICK;

function onEvent(event: SessionEvent): void {
  if (event.type !== "tool_result") return;
  recordActivity(event.id, !("error" in event.result), detailOf(event.result));
}

function detailOf(result: unknown): string {
  if (result && typeof result === "object" && "error" in result) {
    return (result as { error: { code: string } }).error.code;
  }
  return "ok";
}
</script>

<template>
  <main class="page">
    <Workspace />
    <DemoConsole v-model:gate-enabled="gateEnabled" />
    <AgentDock
      title="让 agent 操作这个工作台"
      :quick="quick"
      v-bind="{ ...(scripted ? { llm: scripted } : {}), ...(config ? { config } : {}) }"
      :gate="() => gateEnabled"
      @event="onEvent"
    />
    <p class="page__note">
      025：hover 是唯一新原语；拖拽 / 上传 / 日期 / 图表都不靠「模拟鼠标」，而是用动作序列和业务注入。
      右上角控制台能看到每条流程（流程: N 步）以及 hover 动作；浮窗里每条任务只发 **1 次**流程调用。
    </p>
  </main>
</template>

<style>
body { margin: 0; background: #f8fafc; font-family: system-ui, sans-serif; }
.page { padding-bottom: 96px; }
.page__note { margin: 16px 24px 0; color: #94a3b8; font-size: 12px; }
</style>
