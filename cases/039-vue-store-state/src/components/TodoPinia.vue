<script setup lang="ts">
import { useAgentStoreState } from "@plingjs/vue";
import TodoApp from "./TodoApp.vue";
import { piniaTodos, useTodoPiniaStore } from "../stores/pinia";

const store = useTodoPiniaStore();
const todos = piniaTodos(store);

// 接入只多这一处：显式挑 5 个对 agent 有意义的值，不把整个 store 倒出去。
useAgentStoreState("todo", store, ["query", "filter", "counts", "allDone", "isFiltered"], {
  description: "Todo（Pinia）：当前搜索词、筛选、计数与是否整体完成",
});
</script>

<template>
  <TodoApp :todos="todos" />
</template>
