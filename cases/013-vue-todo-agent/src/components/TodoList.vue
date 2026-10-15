<script setup lang="ts">
import { useTodos } from "../composables/todos";
import TodoItem from "./TodoItem.vue";

const { visible, counts } = useTodos();
</script>

<template>
  <ul class="list">
    <TodoItem v-for="todo in visible" :key="todo.id" :todo="todo" />
  </ul>

  <p v-if="visible.length === 0" class="list__empty">
    {{ counts.total === 0 ? "还没有待办，上面加一条试试。" : "没有符合当前筛选的待办。" }}
  </p>
</template>

<style scoped>
.list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 380px;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: auto;
}
.list__empty {
  margin: 0;
  padding: 24px 0;
  color: #94a3b8;
  font-size: 13px;
  text-align: center;
}
</style>
