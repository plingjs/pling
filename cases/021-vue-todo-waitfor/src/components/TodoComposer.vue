<script setup lang="ts">
import { useTodos } from "../composables/todos";
import { PRIORITY_OPTIONS } from "../types";

const todos = useTodos();
const { draft, draftPriority } = todos;

/**
 * 有了它，agent 执行「添加」时会**等这一条真的进列表**再下结论（S4 的 `expect`）。
 *
 * 判据读的是业务状态（`lastAdded`），不是 DOM：加没加进去是业务最清楚的事，
 * 让它自己说，比框架去猜「列表里有没有一条文案相同的」稳得多。
 */
const expect = {
  desc: "新待办出现在列表里",
  check: () => todos.lastAdded.value !== null,
};
</script>

<template>
  <form class="composer" @submit.prevent="todos.add()">
    <input
      v-model="draft"
      class="composer__input"
      placeholder="要做点什么？回车或点「添加」"
      v-tool="{ id: 'composer_text', action: 'fill', desc: '输入要新增的待办内容（只填入输入框，还需要再提交）' }"
    />
    <select
      v-model="draftPriority"
      class="composer__priority"
      v-tool="{ id: 'composer_priority', desc: '选择这条新待办的优先级（low / normal / high）' }"
    >
      <option v-for="option in PRIORITY_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
    <button
      class="composer__submit"
      type="submit"
      :disabled="draft.trim() === '' || todos.busy.value"
      v-tool="{ id: 'composer_submit', desc: '把输入框里的内容加进待办列表（输入框为空时不可用）', expect }"
    >
      {{ todos.busy.value ? "提交中…" : "添加" }}
    </button>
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
