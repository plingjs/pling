<script setup lang="ts">
import { storeToRefs } from "pinia";
import { STATUS_OPTIONS } from "../data/orders";
import { useOrderStore } from "../stores/orderStore";
import PEButton from "./ui/PEButton.vue";
import PEInput from "./ui/PEInput.vue";
import PESelect from "./ui/PESelect.vue";

const order = useOrderStore();
const { query, status, ascending } = storeToRefs(order);
</script>

<template>
  <div class="toolbar">
    <PEInput v-model="query" placeholder="订单号 / 客户" @enter="order.submitSearch()" />
    <PEButton variant="primary" @click="order.submitSearch()">搜索</PEButton>
    <PESelect :model-value="status" :options="STATUS_OPTIONS" @update:model-value="order.setStatus" />
    <PEButton @click="order.toggleSort()">{{ ascending ? "金额 ↑ 升序" : "金额 ↓ 降序" }}</PEButton>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
</style>
