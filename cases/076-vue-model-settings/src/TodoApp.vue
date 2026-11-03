<script setup lang="ts">
import { ref } from "vue";
import { useAgentState } from "@plingjs/vue";

interface Todo {
  id: string;
  text: string;
  done: boolean;
}

const todos = ref<Todo[]>([
  { id: "t1", text: "Read one chapter", done: false },
  { id: "t2", text: "Water the plants", done: true },
  { id: "t3", text: "Prepare tomorrow's notes", done: false },
]);
const draft = ref("");
let seq = 3;

useAgentState(
  "todo",
  () => ({
    total: todos.value.length,
    open: todos.value.filter((todo) => !todo.done).length,
    items: todos.value.map(({ id, text, done }) => ({ id, text, done })),
  }),
  { description: "Current todo list: counts and items" },
);

function add(): void {
  const text = draft.value.trim();
  if (!text) return;
  todos.value.push({ id: `t${++seq}`, text, done: false });
  draft.value = "";
}

function toggle(todo: Todo): void {
  todo.done = !todo.done;
}

function remove(id: string): void {
  todos.value = todos.value.filter((todo) => todo.id !== id);
}
</script>

<template>
  <section class="todo" aria-labelledby="todo-title">
    <header class="todo__head">
      <div>
        <h2 id="todo-title">Today</h2>
        <p>{{ todos.filter((todo) => !todo.done).length }} open · {{ todos.length }} total</p>
      </div>
      <span class="todo__badge">business component</span>
    </header>

    <form class="composer" @submit.prevent="add">
      <input
        v-model="draft"
        placeholder="What needs to be done?"
        aria-label="New todo"
        v-tool="{ id: 'composer_text', action: 'fill', desc: 'Fill the new-todo input (does not submit it)' }"
      />
      <button type="submit" :disabled="!draft.trim()" v-tool="{ id: 'composer_submit', desc: 'Add the input text to the list' }">
        Add
      </button>
    </form>

    <ul class="list">
      <li
        v-for="todo in todos"
        :key="todo.id"
        class="item"
        :class="{ done: todo.done }"
        v-record="{ data: todo, fields: { text: todo.text, done: todo.done } }"
      >
        <input
          type="checkbox"
          :checked="todo.done"
          :aria-label="`Toggle ${todo.text}`"
          v-tool="{ id: `toggle@${todo.id}`, desc: `Mark ${todo.text} as ${todo.done ? 'open' : 'done'}` }"
          @change="toggle(todo)"
        />
        <span class="item__text">{{ todo.text }}</span>
        <button
          type="button"
          class="item__remove"
          v-tool="{ id: `remove@${todo.id}`, kind: 'danger', desc: `Delete ${todo.text}` }"
          @click="remove(todo.id)"
        >
          Delete
        </button>
      </li>
    </ul>

    <p v-if="todos.length === 0" class="empty">Nothing left. Add a task above.</p>
  </section>
</template>

<style scoped>
.todo {
  display: flex;
  flex-direction: column;
  gap: 14px;
  align-self: start;
  padding: 22px;
  border: 1px solid #dbe6f2;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 16px 40px rgb(15 23 42 / 7%);
}
.todo__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.todo__head h2 {
  margin: 0;
  font-size: 22px;
}
.todo__head p {
  margin: 4px 0 0;
  color: #64748b;
  font-size: 13px;
}
.todo__badge {
  padding: 4px 8px;
  border-radius: 999px;
  background: #eef6ff;
  color: #1677c8;
  font-size: 11px;
  white-space: nowrap;
}
.composer {
  display: flex;
  gap: 8px;
}
.composer input {
  flex: 1;
  min-width: 0;
  padding: 9px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 9px;
  font: inherit;
  font-size: 14px;
}
.composer button {
  padding: 9px 16px;
  border: 0;
  border-radius: 9px;
  background: #2e9df7;
  color: #fff;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.composer button:disabled {
  background: #cbd5e1;
  cursor: not-allowed;
}
.list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border: 1px solid #e2e8f0;
  border-radius: 9px;
}
.item.done .item__text {
  color: #94a3b8;
  text-decoration: line-through;
}
.item__text {
  flex: 1;
  font-size: 14px;
}
.item__remove {
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #b91c1c;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.item__remove:hover {
  background: #fee2e2;
}
.empty {
  margin: 0;
  padding: 20px 0;
  color: #94a3b8;
  font-size: 13px;
  text-align: center;
}
</style>
