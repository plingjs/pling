<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useDragSort } from "../composables/drag-sort";
import { useTodos } from "../composables/todos";
import { PRIORITY_LABEL, PRIORITY_OPTIONS, type Priority, type Todo } from "../types";

const props = defineProps<{ todo: Todo }>();
const todos = useTodos();
const drag = useDragSort();
const { editingId, editingText } = todos;

const editing = computed(() => editingId.value === props.todo.id);
const isDragging = computed(() => drag.dragId.value === props.todo.id);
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
    017 起的一行 `v-record`：把这一条待办登记成「记录」。
    从此模型不只看到「能删 t4」，还看得到「t4 是「给猫买猫粮」，未完成，低优先级」。
    这里用完整写法：只暴露三个对判断有用的字段（`createdAt` 这种时间戳对模型没用，白占 token）。
  -->
  <li
    class="item"
    :class="[`item--${todo.priority}`, { 'is-done': todo.done, 'is-editing': editing, 'is-dragging': isDragging, 'is-over': drag.overId.value === todo.id }]"
    v-record="{
      data: todo,
      fields: { 内容: todo.text, 已完成: todo.done, 优先级: PRIORITY_LABEL[todo.priority] },
    }"
    @dragover.prevent="drag.over($event, todo.id)"
    @drop.prevent="drag.drop($event)"
  >
    <!--
      拖拽手柄：拖它是**手势**，不是动作 —— 所以这里没有 `v-tool`。
      agent 那边对应的是一个普通动作（把某条挪到第几位），用的是同一个 `todos.moveToIndex`。
    -->
    <span
      class="item__handle"
      draggable="true"
      role="button"
      :aria-label="`拖动「${todo.text}」调整顺序`"
      title="按住拖到别的位置"
      @dragstart="drag.start($event, todo.id)"
      @dragend="drag.end()"
    >⠿</span>

    <input
      class="item__check"
      type="checkbox"
      :checked="todo.done"
      :aria-label="`标记「${todo.text}」为${todo.done ? '未完成' : '已完成'}`"
      v-tool="{
        id: `toggle@${todo.id}`,
        desc: `把「${todo.text}」标记为${todo.done ? '未完成' : '已完成'}`,
      }"
      @change="onToggle"
    />

    <!--
      这四个按钮（保存 / 取消 / 编辑 / 删除）在 020 里**没有任何 v-tool** ——
      它们是 L1 自动派生出来的：框架按文案推出 `save@t4` / `cancel@t4` / `edit@t4` / `remove@t4`，
      行身份来自上面那个 `v-record`（`data-pling-record` 是进程内的记号，不写进 DOM）。
      说明只剩下「点击「删除」」这种大白话 —— 文案本身的语义，框架不替开发者补。
    -->
    <template v-if="editing">
      <input
        ref="input"
        v-model="editingText"
        class="item__edit"
        v-tool="{
          id: `edit_text@${todo.id}`,
          action: 'fill',
          desc: `编辑「${todo.text}」的文本（只填入编辑框，还需要再保存）`,
        }"
        @keydown.enter="todos.commitEdit()"
        @keydown.esc="todos.cancelEdit()"
        @blur="todos.commitEdit()"
      />
      <!--
        021 起这两行多了一个 `v-tool`：不是为了让 agent 能点（它本来就能，派生会认出来），
        而是为了说清「点完之后该发生什么」—— `expect` 让框架**等到它发生**再下结论。
        保存要走一次接口，不等的话回执只能说「无变化」。
      -->
      <button
        class="item__btn"
        type="button"
        @mousedown.prevent
        @click="todos.commitEdit()"
        v-tool="{
          id: `save@${todo.id}`,
          desc: `保存「${todo.text}」的修改（退出编辑态）`,
          expect: { desc: '这一条退出编辑态（服务端已确认）', check: () => !editing },
        }"
      >
        保存
      </button>
      <button
        class="item__btn"
        type="button"
        @mousedown.prevent
        @click="todos.cancelEdit()"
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
      >
        编辑
      </button>
      <!--
        删除原本是**派生**出来的（020：文案「删除」+ 行身份 → `remove@t4`）。
        021 把它写回声明，只为一件事：**告诉框架「删完之后该变成什么样」**。
        id 写法刻意和派生规则完全一致（`remove@行id`），所以模型那边感觉不到区别 ——
        变的只有 `source`（declared）和这条动作从此**可以被等**。
      -->
      <button
        class="item__btn item__btn--danger"
        type="button"
        @click="todos.remove(todo.id)"
        v-tool="{
          id: `remove@${todo.id}`,
          kind: 'danger',
          desc: `删除待办「${todo.text}」（不可逆）`,
          expect: {
            desc: `「${todo.text}」从列表里消失`,
            check: () => !todos.items.value.some((item) => item.id === todo.id),
          },
        }"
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
.item__handle {
  flex: none;
  padding: 0 2px;
  color: #cbd5e1;
  font-size: 14px;
  line-height: 1;
  cursor: grab;
  user-select: none;
}
.item__handle:active {
  cursor: grabbing;
}
.item.is-dragging {
  opacity: 0.45;
}
.item.is-over {
  outline: 2px dashed #93c5fd;
  outline-offset: -2px;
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
