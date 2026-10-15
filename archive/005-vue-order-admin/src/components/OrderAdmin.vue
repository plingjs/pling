<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { makeOrders, STATUS_LABEL, STATUS_OPTIONS, type Order } from "../data/orders";
import { usePageelf } from "../tool/directive";
import SortToggle from "./SortToggle.vue";
import StatusSelect from "./StatusSelect.vue";

const pageelf = usePageelf();

const orders = ref<Order[]>(makeOrders());
const query = ref("");
const appliedQuery = ref("");
const status = ref("all");
const ascending = ref(false);

const WINDOW = 10;
const windowStart = ref(0);

const filtered = computed(() => {
  const keyword = appliedQuery.value.toLowerCase();
  return orders.value
    .filter((order) => status.value === "all" || order.status === status.value)
    .filter(
      (order) => !keyword || order.id.toLowerCase().includes(keyword) || order.customer.toLowerCase().includes(keyword),
    );
});

const sorted = computed(() =>
  [...filtered.value].sort((a, b) => (ascending.value ? a.amount - b.amount : b.amount - a.amount)),
);

// 当前"窗口"（模拟视口）——只有窗口内的行会被暴露给 agent
const windowed = computed(() => sorted.value.slice(windowStart.value, windowStart.value + WINDOW));
const inWindow = computed(() => new Set(windowed.value.map((order) => order.id)));

function resetWindow(): void {
  windowStart.value = 0;
}
function shiftWindow(delta: number): void {
  const maxStart = Math.max(0, sorted.value.length - WINDOW);
  windowStart.value = Math.min(maxStart, Math.max(0, windowStart.value + delta * WINDOW));
}
function submitSearch(): void {
  appliedQuery.value = query.value.trim();
  resetWindow();
}
function changeStatus(value: string): void {
  status.value = value;
  resetWindow();
}
function toggleSort(): void {
  ascending.value = !ascending.value;
}
function approve(id: string): void {
  const order = orders.value.find((o) => o.id === id);
  if (order) order.status = "approved";
}
function remove(id: string): void {
  orders.value = orders.value.filter((o) => o.id !== id);
}

// 作用域裁剪：只暴露"当前窗口"的行内动作
watchEffect(() => {
  pageelf.setActiveScopes(windowed.value.map((order) => `order:${order.id}`));
});
</script>

<template>
  <section class="admin">
    <h2>订单后台（复杂场景）</h2>

    <p class="row">
      <input
        v-model="query"
        placeholder="订单号 / 客户"
        @keydown.enter="submitSearch"
        v-tool="[
          { id: 'search_query', action: 'fill', desc: '输入订单号或客户关键词' },
          { id: 'search_enter', action: 'press', key: 'Enter', desc: '按回车执行搜索' },
        ]"
      />
      <button type="button" @click="submitSearch" v-tool="{ id: 'search_submit', desc: '执行搜索（提交输入的关键词）' }">
        搜索
      </button>

      <!-- 自定义组件 + run → 保真度 high（注入，保证生效） -->
      <StatusSelect
        v-model="status"
        :options="STATUS_OPTIONS"
        v-tool="{
          id: 'set_status',
          action: 'select',
          desc: '按状态筛选订单（all/pending/approved/rejected）',
          run: (value) => changeStatus(String(value)),
        }"
      />

      <!-- 自定义组件、没给 run → 保真度 low；DOM 模拟（点根元素）不会生效 -->
      <SortToggle
        :ascending="ascending"
        @toggle="toggleSort"
        v-tool="{ id: 'toggle_sort', desc: '切换按金额排序（低保真度示例：DOM 模拟不生效）' }"
      />
    </p>

    <p class="row">
      <button type="button" :disabled="windowStart <= 0" @click="shiftWindow(-1)" v-tool="{ id: 'window_prev', desc: '上一个窗口' }">
        上一个窗口
      </button>
      <span>暴露窗口：第 {{ windowStart + 1 }} ~ {{ Math.min(windowStart + WINDOW, sorted.length) }} 行</span>
      <button
        type="button"
        :disabled="windowStart + WINDOW >= sorted.length"
        @click="shiftWindow(1)"
        v-tool="{ id: 'window_next', desc: '下一个窗口' }"
      >
        下一个窗口
      </button>
    </p>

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
          <tr v-for="order in sorted" :key="order.id" :class="{ scoped: inWindow.has(order.id) }">
            <td>{{ order.id }}</td>
            <td>{{ order.customer }}</td>
            <td>{{ order.amount }}</td>
            <td>{{ STATUS_LABEL[order.status] }}</td>
            <td class="row">
              <button
                type="button"
                @click="approve(order.id)"
                v-tool="{ id: `approve@order:${order.id}`, scope: `order:${order.id}`, desc: `审批通过订单 ${order.id}` }"
              >
                审批
              </button>
              <button
                type="button"
                @click="remove(order.id)"
                v-tool="{ id: `remove@order:${order.id}`, scope: `order:${order.id}`, kind: 'danger', desc: `删除订单 ${order.id}` }"
              >
                删除
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="meta">共 {{ sorted.length }} 条；高亮行 = 当前暴露给 agent 的作用域</p>
  </section>
</template>

<style scoped>
.row {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.table-wrap {
  max-height: 340px;
  overflow: auto;
  border: 1px solid #ddd;
}
.orders {
  width: 100%;
  border-collapse: collapse;
}
.orders th,
.orders td {
  border-bottom: 1px solid #eee;
  padding: 4px 8px;
  text-align: left;
}
.scoped {
  background: #e8f5e9;
}
.meta {
  color: #666;
}
</style>
