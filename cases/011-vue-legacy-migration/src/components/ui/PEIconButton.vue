<script setup lang="ts">
/**
 * 行内小图标按钮。根元素同样是原生 `<button>`（图标是内联 SVG），
 * 所以行内动作 `v-tool` 也直接是 high。
 */
withDefaults(defineProps<{ title?: string; danger?: boolean }>(), { title: "", danger: false });
</script>

<template>
  <button class="pe-icon-btn" :class="{ 'pe-icon-btn--danger': danger }" type="button" :title="title">
    <slot />
  </button>
</template>

<style scoped>
.pe-icon-btn {
  width: 26px;
  height: 26px;
  border: 1px solid #cfd6e4;
  border-radius: 6px;
  background: #fff;
  color: #2e7d32;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}
.pe-icon-btn--danger {
  border-color: #f0c2c2;
  color: #c62828;
}
</style>
