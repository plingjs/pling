<script setup lang="ts">
/**
 * 案例 035：**存在感（S13）** —— agent 动手时，人看得见它在动哪。
 *
 * 接入方式和以前一模一样：两行（`createPling()` + `app.use`）+ 一个 `<AgentDock />`。
 * 这一版没有新增任何「高亮」相关的声明 —— 高亮是框架按动作目标自己画的。
 *
 * 值得亲手试的两个场景：
 *   1. 输入「把所有未完成的待办都标成完成」：每点一次，目标上会亮一下；
 *   2. 输入「上传附件」：框架停下等你，并且**光圈落在那个上传按钮上**。
 */
import { AgentDock } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

const QUICK = ["上传附件", "导出待办", "把已完成的待办都清掉"];
</script>

<template>
  <main class="page">
    <TodoApp class="page__app" />
    <p class="page__note">
      035：存在感。agent 每操作一个控件，那个控件会亮一下（默认 700ms）；
      需要你亲自做的步骤（上传 / 验证码）会一直亮着，直到你完成。
      业务代码里没有一行高亮逻辑 —— 把 <code>presence: false</code> 传给 <code>createPling</code> 就能整体关掉。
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
