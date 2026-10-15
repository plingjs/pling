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
  <!--
    迁移点 ③：给列表容器加一个「区域」。
    子元素的 v-tool 自动继承这个作用域；框架还会自动生成两个探索动作
    （把页面滚过来 / 区域内向下翻），并只把「此刻真正可见的那几行」暴露给 agent。
  -->
  <div class="table-wrap" v-scope="{ id: 'orders', label: '订单列表' }">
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
            <!-- 迁移点 ④：行内动作。id 里带行号（`approve@order:SO-1001`）——42 行不会变成 42 个同名动作 -->
            <PEIconButton
              title="审批"
              v-tool="{ id: `approve@order:${row.id}`, desc: `审批通过订单 ${row.id}` }"
              @click="approve(row.id)"
            >
              ✓
            </PEIconButton>
            <!-- 删除不可逆：声明成 danger，确认闸门下永远只批这一次 -->
            <PEIconButton
              danger
              title="删除"
              v-tool="{ id: `remove@order:${row.id}`, kind: 'danger', desc: `删除订单 ${row.id}` }"
              @click="remove(row.id)"
            >
              ✕
            </PEIconButton>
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
