<script setup lang="ts">
import { useRouter } from "vue-router";
import { orders, STATUS_LABEL } from "../data/orders";

const router = useRouter();

function open(id: string): void {
  void router.push({ name: "order-detail", params: { id } });
}
</script>

<template>
  <section
    class="orders"
    v-scope="{ id: 'orders_page', label: '订单列表页', role: 'page', description: '浏览订单并进入某一条的详情' }"
  >
    <header class="orders__head">
      <p class="orders__eyebrow">订单管理</p>
      <h1>订单列表</h1>
      <p>点「查看」进入详情页；路由会从 <code>/orders</code> 变到 <code>/orders/SO-…</code>。</p>
    </header>

    <table class="orders__table">
      <thead>
        <tr>
          <th>订单号</th>
          <th>客户</th>
          <th>金额</th>
          <th>状态</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="order in orders"
          :key="order.id"
          v-record="{
            data: order,
            fields: { 客户: order.customer, 金额: order.amount, 状态: STATUS_LABEL[order.status] },
          }"
        >
          <td><code>{{ order.id }}</code></td>
          <td>{{ order.customer }}</td>
          <td>¥{{ order.amount }}</td>
          <td><span class="status" :class="`status--${order.status}`">{{ STATUS_LABEL[order.status] }}</span></td>
          <td class="orders__action">
            <button
              type="button"
              @click="open(order.id)"
              v-tool="{ id: `open@order:${order.id}`, desc: `打开订单 ${order.id} 的详情页`, kind: 'read' }"
            >
              查看
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.orders {
  padding: 24px;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 12px 32px rgb(15 23 42 / 6%);
}
.orders__eyebrow {
  margin: 0 0 6px;
  color: #2e9df7;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .12em;
  text-transform: uppercase;
}
.orders__head h1 {
  margin: 0 0 6px;
  font-size: 24px;
}
.orders__head p {
  margin: 0 0 20px;
  color: #64748b;
  font-size: 13px;
}
.orders__head code {
  color: #475569;
}
.orders__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
th,
td {
  padding: 10px 8px;
  border-bottom: 1px solid #e2e8f0;
  text-align: left;
}
th {
  color: #64748b;
  font-weight: 500;
}
.orders__action {
  text-align: right;
}
button {
  padding: 6px 12px;
  border: 1px solid #bae6fd;
  border-radius: 8px;
  background: #f0f9ff;
  color: #0369a1;
  font-size: 12px;
  cursor: pointer;
}
button:hover {
  background: #e0f2fe;
}
.status {
  display: inline-flex;
  padding: 2px 8px;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 11px;
}
.status--processing {
  background: #fff7ed;
  color: #c2410c;
}
.status--shipped {
  background: #ecfdf5;
  color: #047857;
}
</style>
