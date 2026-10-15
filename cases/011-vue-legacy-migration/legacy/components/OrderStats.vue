<script setup lang="ts">
import { storeToRefs } from "pinia";
import { useOrderStore } from "../stores/orderStore";

const order = useOrderStore();
const { total, shown, pendingCount } = storeToRefs(order);
</script>

<template>
  <section class="stats">
    <div class="stat">
      <span class="stat__value">{{ shown }}</span>
      <span class="stat__label">当前显示</span>
    </div>
    <div class="stat">
      <span class="stat__value">{{ total }}</span>
      <span class="stat__label">订单总数</span>
    </div>
    <div class="stat">
      <span class="stat__value">{{ pendingCount }}</span>
      <span class="stat__label">待审批</span>
    </div>
  </section>
</template>

<style scoped>
.stats {
  display: flex;
  gap: 12px;
  margin: 12px 0;
}
.stat {
  flex: 1;
  padding: 10px 12px;
  border: 1px solid #e3e8f0;
  border-radius: 8px;
  background: #fafbfe;
}
.stat__value {
  display: block;
  font-size: 20px;
  font-weight: 600;
}
.stat__label {
  color: #667;
  font-size: 12px;
}
</style>
