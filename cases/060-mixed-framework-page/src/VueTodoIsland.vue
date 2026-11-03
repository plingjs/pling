<script setup lang="ts">
import { ref } from "vue";

interface Todo {
  id: string;
  text: string;
  done: boolean;
  toggleTool: {
    id: string;
    desc: string;
    action: "click";
  };
  removeTool: {
    id: string;
    desc: string;
    kind: "danger";
  };
}

const seq = ref(2);
const draft = ref("");

function makeTodo(id: string, text: string, done: boolean): Todo {
  return {
    id,
    text,
    done,
    toggleTool: {
      id: `vue_toggle@${id}`,
      desc: `切换待办「${text}」的完成状态`,
      action: "click",
    },
    removeTool: {
      id: `vue_remove@${id}`,
      desc: `删除 Vue 待办「${text}」`,
      kind: "danger",
    },
  };
}

const todos = ref<Todo[]>([
  makeTodo("v1", "整理周会结论", false),
  makeTodo("v2", "回复客户邮件", true),
]);

const textTool = {
  id: "vue_todo_text",
  desc: "填写 Vue 待办输入框",
  action: "fill" as const,
  params: [{ name: "text", label: "待办内容" }],
};

const addTool = {
  id: "vue_todo_add",
  desc: "把输入框里的内容加入 Vue 待办列表",
  action: "click" as const,
  available: () => (draft.value.trim() ? true : "输入框为空，先填写待办内容"),
};

const clearTool = {
  id: "vue_todo_clear_done",
  desc: "清除 Vue 待办中已完成的条目",
  kind: "danger" as const,
};

function add(): void {
  const text = draft.value.trim();
  if (!text) return;
  todos.value.push(makeTodo(`v${++seq.value}`, text, false));
  draft.value = "";
}

function toggle(id: string): void {
  const todo = todos.value.find((item) => item.id === id);
  if (todo) todo.done = !todo.done;
}

function remove(id: string): void {
  todos.value = todos.value.filter((item) => item.id !== id);
}

function clearDone(): void {
  todos.value = todos.value.filter((item) => !item.done);
}

</script>

<template>
  <section
    class="island island--vue"
    data-island="vue"
    v-scope="{ id: 'vue-todos', label: 'Vue 待办', description: 'Vue 岛内的待办列表，和 React / 原生 JS 共用同一个页面 Agent', role: 'list' }"
  >
    <header class="island__head">
      <span class="badge badge--vue">Vue</span>
      <h2>本周待办</h2>
    </header>

    <div class="composer">
      <input
        v-model="draft"
        aria-label="Vue 新待办"
        placeholder="写一条待办"
        v-tool="textTool"
        @keydown.enter.prevent="add"
      />
      <button v-tool="addTool" @click="add">添加</button>
      <button class="ghost" v-tool="clearTool" @click="clearDone">清除已完成</button>
    </div>

    <ul class="rows">
      <li
        v-for="todo in todos"
        :key="todo.id"
        class="row"
        :class="{ 'row--done': todo.done }"
        v-record="{ data: todo, label: `待办：${todo.text}` }"
      >
        <button class="row__main" v-tool="todo.toggleTool" @click="toggle(todo.id)">
          <span class="check" :class="{ 'check--on': todo.done }">{{ todo.done ? "✓" : "" }}</span>
          <span class="row__text">{{ todo.text }}</span>
        </button>
        <button class="row__danger" v-tool="todo.removeTool" @click="remove(todo.id)">删除</button>
      </li>
    </ul>
  </section>
</template>
