<script setup lang="ts">
import { useTodos } from "../composables/todos";

const todos = useTodos();
const { counts } = todos;
</script>

<template>
  <footer class="footer">
    <span class="footer__stats">共 {{ counts.total }} 条 · 未完成 {{ counts.active }} · 已完成 {{ counts.completed }}</span>
    <button
      class="footer__reset"
      type="button"
      @click="todos.reset()"
      v-tool="{ id: 'reset_all', kind: 'danger', desc: '把列表重置回初始演示数据（会清掉搜索与筛选，不可逆）' }"
    >
      重置为初始数据
    </button>
  </footer>
</template>

<style scoped>
.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px solid #eef2f7;
}
.footer__stats {
  color: #64748b;
  font-size: 12px;
}
.footer__reset {
  padding: 4px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #fff;
  color: #475569;
  font-size: 12px;
  cursor: pointer;
}
</style>
