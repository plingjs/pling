<script setup lang="ts">
import { useTodos } from "../composables/todos";
import { FILTER_OPTIONS } from "../types";

const todos = useTodos();
const { query, filter, counts, allDone, isFiltered, visible, exported } = todos;
</script>

<template>
  <div class="toolbar">
    <div class="toolbar__search">
      <input
        v-model="query"
        class="toolbar__query"
        placeholder="搜索待办…"
        v-tool="{ id: 'search_query', action: 'fill', desc: '按关键词过滤列表（只填入，立即生效）' }"
      />
      <button
        v-if="query !== ''"
        class="toolbar__btn"
        type="button"
        @click="todos.setQuery('')"
        v-tool="{ id: 'search_clear', desc: '清空搜索关键词，回到全部待办' }"
      >
        清空搜索
      </button>
    </div>

    <div class="toolbar__filters">
      <button
        v-for="option in FILTER_OPTIONS"
        :key="option.value"
        type="button"
        class="toolbar__filter"
        :class="{ 'is-active': filter === option.value }"
        @click="todos.setFilter(option.value)"
        v-tool="{
          id: `filter_${option.value}`,
          desc: `只看「${option.label}」的待办（会替换当前筛选）`,
        }"
      >
        {{ option.label }}
        <span class="toolbar__badge">
          {{ option.value === "all" ? counts.total : option.value === "active" ? counts.active : counts.completed }}
        </span>
      </button>
    </div>

    <div class="toolbar__bulk">
      <button
        class="toolbar__btn"
        type="button"
        @click="todos.toggleAll()"
        v-tool="{
          id: 'toggle_all',
          // 唯一的确认声明：这是 write（默认不问），但它一次改的是整张列表 —— 值得问一句。
          // 删除 / 批量清除 / 重置那几个不用标：它们本来就是 danger，永远每次都问。
          confirm: true,
          desc: allDone ? '把所有待办标记为未完成' : '把所有待办标记为已完成',
        }"
      >
        {{ allDone ? "全部取消" : "全部完成" }}
      </button>
      <button
        class="toolbar__btn"
        type="button"
        :disabled="counts.completed === 0"
        @click="todos.clearCompleted()"
        v-tool="{
          id: 'clear_completed',
          kind: 'danger',
          desc: `删除全部 ${counts.completed} 条已完成的待办（不可逆，已完成的条数为 0 时不可用）`,
        }"
      >
        清除已完成（{{ counts.completed }}）
      </button>
      <button
        class="toolbar__btn"
        type="button"
        @click="todos.openExport()"
        v-tool="[
          { id: 'open_export', desc: '打开导出面板（导出前必须由本人输入验证码）' },
          {
            id: 'export_todos',
            desc: '导出全部待办（打开面板，然后请用户亲自输入验证码并确认）',
            steps: [
              { action: 'open_export', desc: '打开导出面板' },
              { action: 'export_submit', desc: '请用户输入验证码并确认导出' },
            ],
          },
        ]"
      >
        导出待办
      </button>
    </div>
  </div>

  <p v-if="isFiltered" class="toolbar__hint">
    已筛选：{{ counts.total }} 条里显示 {{ visible.length }} 条
  </p>
  <p v-if="exported" class="toolbar__exported">
    已导出 {{ exported.length }} 条待办：{{ exported.map((todo) => todo.text).join("；") }}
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
.toolbar__exported {
  margin: 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: #ecfdf5;
  color: #047857;
  font-size: 12px;
}
</style>
