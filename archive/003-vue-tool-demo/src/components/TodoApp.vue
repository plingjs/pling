<script setup lang="ts">
import { ref } from "vue";
import type { Filter, TodoApi } from "../todo/createTodo";

const props = defineProps<{ todo: TodoApi }>();
const draft = ref("");

const filters: Filter[] = ["all", "active", "done"];
const filterLabel: Record<Filter, string> = { all: "全部", active: "未完成", done: "已完成" };

function submit(): void {
  props.todo.addTodo(draft.value);
  draft.value = "";
}
</script>

<template>
  <section class="todo">
    <h2>待办（真实功能）</h2>

    <p class="row">
      <input v-model="draft" placeholder="要做什么？" @keydown.enter="submit" />
      <button type="button" @click="submit">添加</button>
    </p>

    <ul class="list">
      <li v-for="item in todo.visible" :key="item.id">
        <input type="checkbox" :checked="item.done" @change="todo.toggleTodo(item.id)" />
        <span :class="{ done: item.done }">{{ item.text }}</span>
        <button type="button" @click="todo.removeTodo(item.id)">删除</button>
      </li>
    </ul>

    <p class="row">
      <button
        v-for="f in filters"
        :key="f"
        type="button"
        :disabled="todo.filter === f"
        @click="todo.setFilter(f)"
      >
        {{ filterLabel[f] }}
      </button>
      <button type="button" @click="todo.clearCompleted()">清除已完成</button>
    </p>

    <p class="meta">剩余 {{ todo.remaining }} 项</p>
  </section>
</template>

<style scoped>
.row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.list {
  list-style: none;
  padding: 0;
}
.list li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}
.list span {
  flex: 1;
}
.done {
  text-decoration: line-through;
  color: #999;
}
.meta {
  color: #666;
}
</style>
