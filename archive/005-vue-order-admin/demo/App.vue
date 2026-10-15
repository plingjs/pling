<script setup lang="ts">
import OrderAdmin from "../src/components/OrderAdmin.vue";
import ToolPanel from "../src/components/ToolPanel.vue";
</script>

<template>
  <main class="layout">
    <OrderAdmin />
    <ToolPanel />
  </main>
</template>

<style>
body {
  font-family: system-ui, sans-serif;
  margin: 0;
}
.layout {
  display: grid;
  grid-template-columns: 3fr 2fr;
  gap: 24px;
  padding: 24px;
  align-items: start;
}
</style>
