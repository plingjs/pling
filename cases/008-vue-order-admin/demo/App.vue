<script setup lang="ts">
import type { Snapshot } from "@pageelf/core";
import { AgentPanel, type ExecutedEvent } from "@pageelf/vue";
import { ref } from "vue";
import OrderAdmin from "../src/components/OrderAdmin.vue";
import { recordActivity } from "../src/data/activity";

/** 业务侧接住面板的动作事件，落到业务自己的审计日志里（框架不关心业务怎么记） */
function onExecuted(event: ExecutedEvent): void {
  recordActivity(event.id, event.ok, event.detail);
}

const composeResult = ref("");
type Execute = (id: string, args?: Record<string, unknown>) => Promise<unknown>;

/** 输入序列：type 只是第一步，必须再 press(Enter) 才真正搜索 */
async function composeSearch(execute: Execute): Promise<void> {
  await execute("search_query", { text: "SO-1024" });
  composeResult.value = JSON.stringify(await execute("search_enter", { key: "Enter" }));
}

/** 元素级组合：审批当前可见区里的第一条订单 */
async function composeApproveFirst(execute: Execute, snapshot: Snapshot): Promise<void> {
  const first = snapshot.actions.find((action) => action.id.startsWith("approve@"));
  composeResult.value = first
    ? JSON.stringify(await execute(first.id))
    : "当前可见区内没有可审批的订单（试试先滚动列表）";
}
</script>

<template>
  <main class="layout">
    <OrderAdmin />
    <!--
      面板来自框架包 @pageelf/vue；业务专属的东西通过插槽 / 事件接进去。
      面板固定视口高度、自己滚动：它随可见性增减内容，参与文档高度会造成
      「滚动 → 面板变矮 → 文档变矮 → scrollTop 被夹回」的自咬回路。
    -->
    <div class="panel-col">
      <AgentPanel title="agent 面板（来自 @pageelf/vue）" @executed="onExecuted">
        <template #compose="{ execute, snapshot }">
          <strong>组合示例（业务侧注入）：</strong>
          <button type="button" @click="composeSearch(execute)">输入关键词 → 回车搜索</button>
          <button type="button" @click="composeApproveFirst(execute, snapshot)">审批当前可见区第一条订单</button>
          <code v-if="composeResult">{{ composeResult }}</code>
        </template>
      </AgentPanel>
    </div>
  </main>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
  margin: 0;
}
.layout {
  display: grid;
  grid-template-columns: 3fr 2fr;
  gap: 24px;
  padding: 24px;
  align-items: start;
}
.panel-col {
  position: sticky;
  top: 24px;
  height: calc(100vh - 48px);
  display: flex;
  flex-direction: column;
}
.panel-col > .panel {
  flex: 1;
  min-height: 0;
  overflow: auto;
}
</style>
