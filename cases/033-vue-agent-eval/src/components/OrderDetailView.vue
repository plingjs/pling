<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { findOrder, STATUS_LABEL, STATUS_OPTIONS, type OrderStatus } from "../data/orders";

const route = useRoute();
const router = useRouter();

const id = computed(() => {
  const value = route.params.id;
  return Array.isArray(value) ? (value[0] ?? "") : String(value ?? "");
});
const order = computed(() => findOrder(id.value));

function setStatus(status: OrderStatus): void {
  const current = order.value;
  if (current) current.status = status;
}

function back(): void {
  void router.push({ name: "orders" });
}
</script>

<template>
  <section
    v-if="order"
    class="detail"
    v-scope="{ id: 'order_detail_page', label: '订单详情页', role: 'page', description: '查看单个订单并修改处理状态' }"
  >
    <header class="detail__head">
      <button type="button" class="detail__back" @click="back" v-tool="{ id: 'back_to_orders', desc: '返回订单列表', kind: 'read' }">
        ← 返回列表
      </button>
      <p class="detail__eyebrow">订单详情</p>
      <h1>{{ order.id }}</h1>
      <p>当前路由参数里的 id 是 <code>{{ id }}</code>。</p>
    </header>

    <div
      class="detail__card"
      v-record="{ data: order, fields: { 客户: order.customer, 金额: order.amount, 状态: STATUS_LABEL[order.status] } }"
    >
      <dl>
        <div><dt>客户</dt><dd>{{ order.customer }}</dd></div>
        <div><dt>金额</dt><dd>¥{{ order.amount }}</dd></div>
        <div><dt>状态</dt><dd><span class="status" :class="`status--${order.status}`">{{ STATUS_LABEL[order.status] }}</span></dd></div>
      </dl>

      <div class="detail__actions">
        <span>把状态改为：</span>
        <button
          v-for="status in STATUS_OPTIONS"
          :key="status"
          type="button"
          :class="{ active: order.status === status }"
          @click="setStatus(status)"
          v-tool="{
            id: `set_status@${status}`,
            desc: `把订单 ${order.id} 的状态改为「${STATUS_LABEL[status]}」`,
            kind: 'write',
          }"
        >
          {{ STATUS_LABEL[status] }}
        </button>
      </div>
    </div>
  </section>

  <section v-else class="detail detail--missing" v-scope="{ id: 'order_missing_page', label: '订单不存在' }">
    <h1>订单不存在</h1>
    <p>没有找到 id 为 <code>{{ id }}</code> 的订单。</p>
    <button type="button" @click="back" v-tool="{ id: 'back_to_orders', desc: '返回订单列表', kind: 'read' }">返回列表</button>
  </section>
</template>

<style scoped>
.detail {
  padding: 24px;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 12px 32px rgb(15 23 42 / 6%);
}
.detail__head {
  position: relative;
  margin-bottom: 20px;
}
.detail__back {
  margin-bottom: 16px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #0284c7;
  font-size: 13px;
  cursor: pointer;
}
.detail__eyebrow {
  margin: 0 0 6px;
  color: #2e9df7;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .12em;
  text-transform: uppercase;
}
.detail__head h1 {
  margin: 0 0 6px;
  font-size: 26px;
}
.detail__head p {
  margin: 0;
  color: #64748b;
  font-size: 13px;
}
.detail__card {
  padding: 18px;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  background: #f8fafc;
}
dl {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 0 0 18px;
}
dt {
  color: #64748b;
  font-size: 11px;
}
dd {
  margin: 4px 0 0;
  font-size: 15px;
  font-weight: 600;
}
.detail__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: #64748b;
  font-size: 12px;
}
button {
  padding: 6px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #fff;
  color: #334155;
  font-size: 12px;
  cursor: pointer;
}
button:hover,
button.active {
  border-color: #2e9df7;
  background: #f0f9ff;
  color: #0369a1;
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
.detail--missing {
  color: #475569;
}
</style>
