<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>();
</script>

<template>
  <header class="page-header">
    <h1>{{ title }}</h1>
    <p v-if="subtitle">{{ subtitle }}</p>
  </header>
</template>

<style scoped>
.page-header h1 {
  margin: 0;
  font-size: 20px;
}
.page-header p {
  margin: 4px 0 0;
  color: #667;
  font-size: 13px;
}
</style>
