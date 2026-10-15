<script setup lang="ts">
import { storeToRefs } from "pinia";
import { STATUS_LABEL } from "../data/orders";
import { useActivityStore } from "../stores/activityStore";
import { useOrderStore } from "../stores/orderStore";
import PEIconButton from "./ui/PEIconButton.vue";

const order = useOrderStore();
const activity = useActivityStore();
const { sorted } = storeToRefs(order);

function approve(id: string): void {
  order.approve(id);
  activity.record(`approve@order:${id}`, true, "订单已审批通过");
}

function remove(id: string): void {
  order.remove(id);
  activity.record(`remove@order:${id}`, true, "订单已删除");
}
</script>

<template>
  <div class="table-wrap">
    <table class="orders">
      <thead>
        <tr>
          <th>订单号</th>
          <th>客户</th>
          <th>金额</th>
          <th>状态</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in sorted" :key="row.id" :data-order="row.id">
          <td>{{ row.id }}</td>
          <td>{{ row.customer }}</td>
          <td>{{ row.amount }}</td>
          <td>{{ STATUS_LABEL[row.status] }}</td>
          <td class="row-actions">
            <PEIconButton title="审批" @click="approve(row.id)">✓</PEIconButton>
            <PEIconButton danger title="删除" @click="remove(row.id)">✕</PEIconButton>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.table-wrap {
  max-height: 340px;
  margin-top: 12px;
  overflow: auto;
  border: 1px solid #e3e8f0;
  border-radius: 8px;
}
.orders {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.orders th,
.orders td {
  padding: 6px 10px;
  border-bottom: 1px solid #eef1f6;
  text-align: left;
}
.row-actions {
  display: flex;
  gap: 6px;
}
</style>
