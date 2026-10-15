<script setup lang="ts">
/**
 * 自研组件库的按钮。
 *
 * 刻意**没有** `defineOptions({ name })` —— 存量组件库大多如此。
 * 根元素就是原生 `<button>`，所以 `v-tool` 挂上来时框架直接判定 high（原生），不需要任何额外配合。
 */
withDefaults(defineProps<{ variant?: "primary" | "ghost" | "danger"; disabled?: boolean }>(), {
  variant: "ghost",
  disabled: false,
});
</script>

<template>
  <button class="pe-btn" :class="`pe-btn--${variant}`" type="button" :disabled="disabled">
    <slot />
  </button>
</template>

<style scoped>
.pe-btn {
  padding: 6px 12px;
  border: 1px solid #cfd6e4;
  border-radius: 6px;
  background: #fff;
  color: #223;
  font-size: 13px;
  cursor: pointer;
}
.pe-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.pe-btn--primary {
  background: #1f6feb;
  border-color: #1f6feb;
  color: #fff;
}
.pe-btn--danger {
  border-color: #f0c2c2;
  color: #c62828;
}
</style>
