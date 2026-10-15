<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useTodos } from "../composables/todos";
import { PRIORITY_LABEL, PRIORITY_OPTIONS, type Priority, type Todo } from "../types";

const props = defineProps<{ todo: Todo }>();
const todos = useTodos();
const { editingId, editingText } = todos;

const editing = computed(() => editingId.value === props.todo.id);
const input = ref<HTMLInputElement | null>(null);

// 进入编辑态时自动聚焦并全选，和记事本的手感一致
watch(editing, async (on) => {
  if (!on) return;
  await nextTick();
  input.value?.focus();
  input.value?.select();
});

function onToggle(event: Event): void {
  todos.toggle(props.todo.id, (event.target as HTMLInputElement).checked);
}

function onPriority(event: Event): void {
  todos.setPriority(props.todo.id, (event.target as HTMLSelectElement).value as Priority);
}
</script>

<template>
    <!--
      confirm: false = 「这个动作不用问用户」：纯视图（筛选 / 搜索 / 进编辑态）和可逆的小动作（勾选 / 编辑 / 新增）。
      有损的（删除单条、批量清除、重置）**不标** —— 默认就要问（danger 更是每次都问）。
    -->
  <li class="item" :class="[`item--${todo.priority}`, { 'is-done': todo.done, 'is-editing': editing }]">
    <input
      class="item__check"
      type="checkbox"
      :checked="todo.done"
      :aria-label="`标记「${todo.text}」为${todo.done ? '未完成' : '已完成'}`"
      v-tool="{
        id: `toggle@${todo.id}`,
        confirm: false,
        desc: `把「${todo.text}」标记为${todo.done ? '未完成' : '已完成'}`,
      }"
      @change="onToggle"
    />

    <template v-if="editing">
      <input
        ref="input"
        v-model="editingText"
        class="item__edit"
        v-tool="{
          id: `edit_text@${todo.id}`,
          confirm: false,
          action: 'fill',
          desc: `编辑「${todo.text}」的文本（只填入编辑框，还需要再保存）`,
        }"
        @keydown.enter="todos.commitEdit()"
        @keydown.esc="todos.cancelEdit()"
        @blur="todos.commitEdit()"
      />
      <button
        class="item__btn"
        type="button"
        @mousedown.prevent
        @click="todos.commitEdit()"
        v-tool="{ id: `save_edit@${todo.id}`, confirm: false, desc: `保存编辑：把编辑框里的文本写回「${todo.text}」` }"
      >
        保存
      </button>
      <button
        class="item__btn"
        type="button"
        @mousedown.prevent
        @click="todos.cancelEdit()"
        v-tool="{ id: `cancel_edit@${todo.id}`, confirm: false, desc: `放弃编辑「${todo.text}」，文本保持不变` }"
      >
        取消
      </button>
    </template>

    <template v-else>
      <span
        class="item__text"
        :title="`双击编辑：${todo.text}`"
        v-tool="{
          id: `start_edit@${todo.id}`,
          confirm: false,
          desc: `编辑「${todo.text}」的文本（进入编辑态）`,
          run: () => todos.startEdit(todo.id),
        }"
        @dblclick="todos.startEdit(todo.id)"
      >
        {{ todo.text }}
      </span>
      <select
        class="item__priority"
        :value="todo.priority"
        :aria-label="`「${todo.text}」的优先级`"
        v-tool="{
          id: `priority@${todo.id}`,
          confirm: false,
          desc: `把「${todo.text}」的优先级改为所选值（low / normal / high）`,
        }"
        @change="onPriority"
      >
        <option v-for="option in PRIORITY_OPTIONS" :key="option.value" :value="option.value">
          {{ PRIORITY_LABEL[option.value] }}
        </option>
      </select>
      <button
        class="item__btn"
        type="button"
        @click="todos.startEdit(todo.id)"
        v-tool="{ id: `edit@${todo.id}`, confirm: false, desc: `编辑「${todo.text}」的文本（进入编辑态）` }"
      >
        编辑
      </button>
      <button
        class="item__btn item__btn--danger"
        type="button"
        @click="todos.remove(todo.id)"
        v-tool="{ id: `remove@${todo.id}`, kind: 'danger', desc: `删除待办「${todo.text}」（不可逆）` }"
      >
        删除
      </button>
    </template>
  </li>
</template>

<style scoped>
.item {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 10px;
  border: 1px solid #e2e8f0;
  border-left: 3px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
}
.item--high {
  border-left-color: #ef4444;
}
.item--normal {
  border-left-color: #3b82f6;
}
.item--low {
  border-left-color: #94a3b8;
}
.item.is-done {
  background: #f8fafc;
}
.item.is-done .item__text {
  color: #94a3b8;
  text-decoration: line-through;
}
.item.is-editing {
  border-color: #2563eb;
  background: #f8fbff;
}
.item__check {
  width: 16px;
  height: 16px;
  flex: none;
  cursor: pointer;
}
.item__text {
  flex: 1;
  font-size: 14px;
  cursor: default;
}
.item__edit {
  flex: 1;
  padding: 5px 8px;
  border: 1px solid #2563eb;
  border-radius: 6px;
  font-size: 14px;
}
.item__priority {
  flex: none;
  padding: 4px 6px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #fff;
  color: #475569;
  font-size: 12px;
}
.item__btn {
  flex: none;
  padding: 4px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #fff;
  color: #334155;
  font-size: 12px;
  cursor: pointer;
}
.item__btn--danger {
  border-color: #fecaca;
  color: #dc2626;
}
</style>
