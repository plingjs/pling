<script setup lang="ts">
import { useAgentStoreState } from "@plingjs/vue";
import TodoApp from "./TodoApp.vue";
import { createTodoVuexStore, vuexTodos } from "../stores/vuex";

const store = createTodoVuexStore();
const todos = vuexTodos(store);

// Vuex 用同一个 API：字段从 state / getters 里显式挑。
useAgentStoreState("todo", store, ["query", "filter", "counts", "allDone", "isFiltered"], {
  description: "Todo（Vuex）：当前搜索词、筛选、计数与是否整体完成",
});
</script>

<template>
  <TodoApp :todos="todos" />
</template>
