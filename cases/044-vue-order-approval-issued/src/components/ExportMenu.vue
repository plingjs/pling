<script setup lang="ts">
// 自定义组件，根元素 <span> 里有两个按钮。
// 对 agent 来说这是「候选不唯一」：框架不知道该点哪个，于是保持 low 并告警。
// 想点对，用 target 选择器消歧（见 OrderAdmin.vue 里的 export_report_targeted）。
const emit = defineEmits<{ export: []; settings: [] }>();
</script>

<template>
  <span class="export-menu">
    <button type="button" class="primary" @click="emit('export')">导出报表</button>
    <button type="button" class="icon" @click="emit('settings')">⚙︎</button>
  </span>
</template>

<style scoped>
.export-menu {
  display: inline-flex;
  gap: 4px;
}
.export-menu .icon {
  padding: 2px 6px;
}
</style>
