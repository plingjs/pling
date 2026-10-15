<script setup lang="ts">
import ToolPanel from "../src/components/ToolPanel.vue";
import TodoApp from "../src/components/TodoApp.vue";
import { createTodo } from "../src/todo/createTodo";
import { createToolkit } from "../src/toolkit/registry";

const toolkit = createToolkit();
const todo = createTodo(toolkit);
</script>

<template>
  <main class="layout">
    <TodoApp :todo="todo" />
    <ToolPanel :toolkit="toolkit" />
  </main>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
  margin: 0;
}
.layout {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  padding: 24px;
}
</style>
