<script setup lang="ts">
import OrderAdmin from "../src/components/OrderAdmin.vue";
import ToolPanel from "../src/components/ToolPanel.vue";
</script>

<template>
  <main class="layout">
    <OrderAdmin />
    <!--
      面板固定在视口高度、自己滚动。原因见 docs/TUTORIAL.md 的「踩坑」一节：
      面板内容随可见性增减，若它参与文档高度，就会形成
      「滚动 → 面板变矮 → 文档变矮 → scrollTop 被夹回」的自咬回路。
    -->
    <div class="panel-col">
      <ToolPanel />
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
