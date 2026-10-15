<script setup lang="ts">
import { useTodos } from "../composables/todos";
import { PRIORITY_OPTIONS } from "../types";

const todos = useTodos();
const { draft, draftPriority } = todos;
</script>

<template>
  <form class="composer" @submit.prevent="todos.add()">
    <input v-model="draft" class="composer__input" placeholder="要做点什么？回车或点「添加」" />
    <select v-model="draftPriority" class="composer__priority">
      <option v-for="option in PRIORITY_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
    <button class="composer__submit" type="submit" :disabled="draft.trim() === ''">添加</button>
  </form>
</template>

<style scoped>
.composer {
  display: flex;
  gap: 8px;
}
.composer__input {
  flex: 1;
  padding: 8px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 14px;
}
.composer__priority {
  padding: 8px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  font-size: 13px;
}
.composer__submit {
  padding: 8px 16px;
  border: 0;
  border-radius: 8px;
  background: #2563eb;
  color: #fff;
  font-size: 14px;
  cursor: pointer;
}
.composer__submit:disabled {
  background: #cbd5e1;
  cursor: not-allowed;
}
</style>
