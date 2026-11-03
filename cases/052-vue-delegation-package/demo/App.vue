<script setup lang="ts">
import { AgentDock } from "@plingjs/vue";
import TicketBoard from "../src/components/TicketBoard.vue";
import DelegationConsole from "../src/components/DelegationConsole.vue";

const quick = [
  "把待处理工单筛选出来，再搜索发票",
  "现在页面上有哪些工单？",
];
</script>

<template>
  <main class="page">
    <div class="page__intro">
      <span>PLING 052</span>
      <p>集成包：HTTP / SSE / 客户端来自 @plingjs/delegation；企业只注入存储、事件与身份。</p>
    </div>
    <div class="workspace">
      <TicketBoard />
      <DelegationConsole />
    </div>
    <AgentDock title="工单助手" :quick="quick" />
  </main>
</template>

<style>
:root {
  color: #172b3f;
  background: #f3f8fd;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
}

body {
  margin: 0;
  min-width: 320px;
  min-height: 100vh;
  background:
    radial-gradient(circle at 10% 0%, rgb(125 202 255 / 20%), transparent 32rem),
    #f3f8fd;
}

.page {
  width: min(1180px, calc(100% - 32px));
  margin: 0 auto;
  padding: 42px 0 120px;
}

.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(320px, 0.9fr);
  align-items: start;
  gap: 16px;
}

.page__intro {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 2px 14px;
  color: #6d8498;
  font-size: 12px;
}

.page__intro span {
  padding: 3px 7px;
  border-radius: 999px;
  background: #dff2ff;
  color: #1678c2;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.08em;
}

.page__intro p {
  margin: 0;
}

@media (max-width: 900px) {
  .workspace {
    grid-template-columns: 1fr;
  }
}
</style>
