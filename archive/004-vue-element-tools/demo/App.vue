<script setup lang="ts">
import ToolPanel from "../src/components/ToolPanel.vue";
import TodoApp from "../src/components/TodoApp.vue";
import { createPolicy } from "../src/core/policy";
import { createRuntime } from "../src/core/runtime";
import { usePageelf } from "../src/tool/directive";

const pageelf = usePageelf();

const runtime = createRuntime({
  registry: pageelf.registry,
  policy: createPolicy(async () => true), // 测试面板：自动批准
  llm: async () => ({ content: "" }),
});
</script>

<template>
  <main class="layout">
    <TodoApp />
    <ToolPanel :registry="pageelf.registry" :runtime="runtime" />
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
