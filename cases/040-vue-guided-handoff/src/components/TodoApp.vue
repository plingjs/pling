<script setup lang="ts">
// 业务根组件：唯一职责是把状态「喂」下去。子组件都通过 useTodos() 取用。
import { provideTodos } from "../composables/todos";
import TodoComposer from "./TodoComposer.vue";
import TodoFooter from "./TodoFooter.vue";
import TodoHeader from "./TodoHeader.vue";
import TodoList from "./TodoList.vue";
import TodoToolbar from "./TodoToolbar.vue";
import TodoExport from "./TodoExport.vue";
import TodoAttachment from "./TodoAttachment.vue";

provideTodos();
</script>

<template>
  <section
    class="todo-app"
    v-scope="{
      id: 'todo_app',
      label: '待办页面',
      role: 'page',
      description: '管理待办、筛选搜索与导出',
    }"
  >
    <TodoHeader />
    <TodoComposer />
    <TodoToolbar />
    <TodoList />
    <TodoAttachment />
    <TodoFooter />
    <TodoExport />
  </section>
</template>

<style scoped>
.todo-app {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 20px;
  border: 1px solid #e3e8f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 10px 30px rgb(15 23 42 / 6%);
}
</style>
