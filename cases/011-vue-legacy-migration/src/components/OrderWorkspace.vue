<script setup lang="ts">
import ActivityLog from "./ActivityLog.vue";
import OrderStats from "./OrderStats.vue";
import OrderTable from "./OrderTable.vue";
import OrderToolbar from "./OrderToolbar.vue";
import PageHeader from "./PageHeader.vue";
</script>

<template>
  <section class="workspace">
    <PageHeader title="订单后台" subtitle="存量项目：Pinia store + 自研组件库" />
    <OrderStats />
    <OrderToolbar />
    <OrderTable />
    <ActivityLog />
  </section>
</template>

<style scoped>
.workspace {
  max-width: 860px;
}
</style>
