<script setup lang="ts">
/**
 * 案例 040：**分步引导（S17）** —— 需要人做的步骤，不再只是一句「请完成」。
 *
 * 接入方式和以前一模一样：两行（`createPling()` + `app.use`）+ 一个 `<AgentDock />`。
 * 接入仍然只有两行 + 一个 `<AgentDock />`；引导步骤写在 handoff 里。
 *
 * 值得亲手试的两个场景：
 *   1. 输入「上传附件」：面板出现「第 1 / 2 步」，光圈落在上传按钮；选完文件后点「下一步」。
 *   2. 输入「导出待办」：第 1 步圈验证码输入框，第 2 步圈「确认导出」。
 */
import { AgentDock } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

const QUICK = ["上传附件", "导出待办", "把已完成的待办都清掉"];
</script>

<template>
  <main class="page">
    <TodoApp class="page__app" />
    <p class="page__note">
      040：分步引导。需要你亲自做的步骤会显示进度、依次圈出目标；
      点「下一步」跟着走，最后一步再交给 agent 继续。
      不想注册成动作、但需要被圈出的元素，用 <code>v-guide-target</code> 标一个 id。
    </p>

    <AgentDock title="Todo 助手" :quick="QUICK" />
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
  padding: 40px 20px 96px;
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
