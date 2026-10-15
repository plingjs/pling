<script setup lang="ts">
/**
 * 案例 014：**业务页面里只剩一个标签**。
 *
 * 上一版（013）这个文件里全是接线：建会话、接事件流、管确认队列、算上下文水位…
 * 现在这些都搬进了框架（`<AgentDock>` 自己搞定），这里只声明两件事：
 * 「挂一个助手」「顺便给两句推荐指令」。
 *
 * 业务组件依旧一行没改 —— 元素上只有 `v-tool`，那是上一版加的。
 * 模型配置也不在这里：`.env.local` 里的 `VITE_AGENT_*` 就是（框架自己读）。
 */
import { AgentDock } from "@pageelf/vue";
import TodoApp from "../src/components/TodoApp.vue";

const QUICK = ["把「给猫买猫粮」标记为完成，然后新增一条「周五团建」", "把已完成的待办都清掉"];
</script>

<template>
  <main class="page">
    <TodoApp class="page__app" />
    <p class="page__note">
      014：业务是纯 Vue + 本地 state，元素上只有 <code>v-tool</code>；右下角的助手来自框架的
      <code>&lt;AgentDock /&gt;</code> —— 这个页面里和 agent 有关的代码，就这一个标签。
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
