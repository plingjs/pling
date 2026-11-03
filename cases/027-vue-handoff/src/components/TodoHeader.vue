<script setup lang="ts">
import { computed } from "vue";
import { useTodos } from "../composables/todos";

const { counts } = useTodos();

const progress = computed(() =>
  counts.value.total === 0 ? 0 : Math.round((counts.value.completed / counts.value.total) * 100),
);
</script>

<template>
  <header class="header">
    <div>
      <h1 class="header__title">今天要做的事</h1>
      <p class="header__sub">共 {{ counts.total }} 条 · 未完成 {{ counts.active }} · 已完成 {{ counts.completed }}</p>
    </div>
    <div class="header__progress">
      <div class="header__track"><div class="header__bar" :style="{ width: `${progress}%` }" /></div>
      <span class="header__percent">{{ progress }}%</span>
    </div>
  </header>
</template>

<style scoped>
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.header__title {
  margin: 0;
  font-size: 20px;
}
.header__sub {
  margin: 4px 0 0;
  color: #64748b;
  font-size: 13px;
}
.header__progress {
  display: flex;
  align-items: center;
  gap: 8px;
}
.header__track {
  width: 140px;
  height: 6px;
  border-radius: 999px;
  background: #eef2f7;
  overflow: hidden;
}
.header__bar {
  height: 100%;
  background: #22c55e;
  transition: width 0.2s ease;
}
.header__percent {
  color: #64748b;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
