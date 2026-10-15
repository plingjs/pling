<script setup lang="ts">
import { useTodos } from "../composables/todos";
import { FILTER_OPTIONS } from "../types";

const todos = useTodos();
const { query, filter, counts, allDone, isFiltered, visible } = todos;
</script>

<template>
  <div class="toolbar">
    <div class="toolbar__search">
      <input v-model="query" class="toolbar__query" placeholder="搜索待办…" />
      <button v-if="query !== ''" class="toolbar__btn" type="button" @click="todos.setQuery('')">清空搜索</button>
    </div>

    <div class="toolbar__filters">
      <button
        v-for="option in FILTER_OPTIONS"
        :key="option.value"
        type="button"
        class="toolbar__filter"
        :class="{ 'is-active': filter === option.value }"
        @click="todos.setFilter(option.value)"
      >
        {{ option.label }}
        <span class="toolbar__badge">
          {{ option.value === "all" ? counts.total : option.value === "active" ? counts.active : counts.completed }}
        </span>
      </button>
    </div>

    <div class="toolbar__bulk">
      <button class="toolbar__btn" type="button" @click="todos.toggleAll()">
        {{ allDone ? "全部取消" : "全部完成" }}
      </button>
      <button class="toolbar__btn" type="button" :disabled="counts.completed === 0" @click="todos.clearCompleted()">
        清除已完成（{{ counts.completed }}）
      </button>
    </div>
  </div>

  <p v-if="isFiltered" class="toolbar__hint">
    已筛选：{{ counts.total }} 条里显示 {{ visible.length }} 条
  </p>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.toolbar__search {
  display: flex;
  gap: 6px;
  flex: 1;
  min-width: 180px;
}
.toolbar__query {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  font-size: 13px;
}
.toolbar__filters {
  display: flex;
  gap: 4px;
  padding: 3px;
  border-radius: 999px;
  background: #f1f5f9;
}
.toolbar__filter {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 5px 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #475569;
  font-size: 13px;
  cursor: pointer;
}
.toolbar__filter.is-active {
  background: #fff;
  color: #0f172a;
  box-shadow: 0 1px 3px rgb(15 23 42 / 12%);
}
.toolbar__badge {
  color: #94a3b8;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.toolbar__bulk {
  display: flex;
  gap: 6px;
}
.toolbar__btn {
  padding: 6px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #334155;
  font-size: 13px;
  cursor: pointer;
}
.toolbar__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.toolbar__hint {
  margin: 0;
  color: #64748b;
  font-size: 12px;
}
</style>
