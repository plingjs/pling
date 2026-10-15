<script setup lang="ts">
import { computed, ref } from "vue";

// === 完全普通的 Vue 业务代码（无 store、无包裹）===
interface Todo {
  id: string;
  text: string;
  done: boolean;
}
type Filter = "all" | "active" | "done";

const todos = ref<Todo[]>([]);
const draft = ref("");
const filter = ref<Filter>("all");
let seq = 0;

const filters: Filter[] = ["all", "active", "done"];
const filterLabel: Record<Filter, string> = { all: "全部", active: "未完成", done: "已完成" };

const visible = computed(() =>
  todos.value.filter((t) => (filter.value === "all" ? true : filter.value === "active" ? !t.done : t.done)),
);
const remaining = computed(() => todos.value.filter((t) => !t.done).length);

function addTodo(): void {
  const value = draft.value.trim();
  if (value) {
    todos.value.push({ id: `t${++seq}`, text: value, done: false });
    draft.value = "";
  }
}
function toggleTodo(id: string): void {
  const target = todos.value.find((t) => t.id === id);
  if (target) target.done = !target.done;
}
function removeTodo(id: string): void {
  todos.value = todos.value.filter((t) => t.id !== id);
}
function setFilter(value: Filter): void {
  filter.value = value;
}
function clearCompleted(): void {
  todos.value = todos.value.filter((t) => !t.done);
}
function completeAll(): void {
  todos.value.forEach((t) => (t.done = true));
}
</script>

<template>
  <section class="todo">
    <h2>待办（存量风格，业务代码没动）</h2>

    <p class="row">
      <input
        v-model="draft"
        placeholder="要做什么？"
        @keydown.enter="addTodo"
        v-tool="{ id: 'draft_input', desc: '待办内容输入框：输入后点“添加”按钮' }"
      />
      <button type="button" @click="addTodo" v-tool="{ id: 'add_todo', desc: '把输入框内容添加为一条待办' }">
        添加
      </button>
    </p>

    <ul class="list">
      <li v-for="item in visible" :key="item.id">
        <input
          type="checkbox"
          :checked="item.done"
          @change="toggleTodo(item.id)"
          v-tool="{ id: `toggle@${item.id}`, desc: `切换“${item.text}”的完成状态` }"
        />
        <span :class="{ done: item.done }">{{ item.text }}</span>
        <button
          type="button"
          @click="removeTodo(item.id)"
          v-tool="{ id: `remove@${item.id}`, desc: `删除待办“${item.text}”`, kind: 'danger' }"
        >
          删除
        </button>
      </li>
    </ul>

    <p class="row">
      <button
        v-for="f in filters"
        :key="f"
        type="button"
        :disabled="filter === f"
        @click="setFilter(f)"
        v-tool="{ id: `filter:${f}`, desc: `筛选：${filterLabel[f]}` }"
      >
        {{ filterLabel[f] }}
      </button>
      <button type="button" @click="clearCompleted" v-tool="{ id: 'clear_completed', desc: '清除所有已完成的待办' }">
        清除已完成
      </button>
      <!-- 注入示例：run 覆盖默认 DOM 模拟，保证触发 -->
      <button type="button" @click="completeAll" v-tool="{ id: 'complete_all', desc: '全部标记为已完成', run: completeAll }">
        全部完成
      </button>
    </p>

    <p class="meta">剩余 {{ remaining }} 项</p>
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
