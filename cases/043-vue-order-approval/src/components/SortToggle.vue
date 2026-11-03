<script setup lang="ts">
// 自定义组件，根元素没有点击处理器（真实控件在里面那个 <button>）。
// 因此对根元素做 DOM 模拟（el.click()）不会发生任何事 —— 低保真度。
defineProps<{ ascending: boolean }>();
const emit = defineEmits<{ toggle: [] }>();
</script>

<template>
  <div class="sort-toggle">
    <button type="button" data-testid="sort-toggle" @click="emit('toggle')">
      按金额{{ ascending ? "升序" : "降序" }}
    </button>
  </div>
</template>

<style scoped>
.sort-toggle {
  display: inline-block;
}
</style>
