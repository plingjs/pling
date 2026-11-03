<script setup lang="ts">
/**
 * 案例 027：**人工接力（S5）** —— 导出待办时需要本人输入验证码。
 *
 * 上一版（013）这个文件里全是接线：建会话、接事件流、管确认队列、算上下文水位…
 * 现在这些都搬进了框架（`<AgentDock>` 自己搞定），这里只声明两件事：
 * 「挂一个助手」「顺便给两句推荐指令」。
 *
 * 业务组件只多了一处声明：导出按钮上的 `handoff`。agent 调用它时，
 * 框架会在面板里请用户亲自输入验证码，而不是替用户猜。
 * 模型配置也不在这里：`.env.local` 里的 `VITE_AGENT_*` 就是（框架自己读）。
 */
import { AgentDock } from "@plingjs/vue";
import TodoApp from "../src/components/TodoApp.vue";

const QUICK = ["导出待办", "把已完成的待办都清掉", "给我制定一天的待办计划"];
</script>

<template>
  <main class="page">
    <TodoApp class="page__app" />
    <p class="page__note">
      027：导出前必须由人输入图形验证码。agent 只会发起「人工接力」，
      面板停下来请你接管；你输入验证码并点「我已完成」之后，它才继续。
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
