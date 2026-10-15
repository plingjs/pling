import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { makeOrders, type Order } from "../data/orders";

/**
 * 存量项目里最典型的样子：列表 + 筛选 + 排序 + 行内操作全塞在一个 store 里，
 * 组件只负责把它们渲染出来。接 pageelf 时这个文件**一个字都不用改**。
 */
export const useOrderStore = defineStore("orders", () => {
  const orders = ref<Order[]>(makeOrders());
  /** 输入框里正在敲的词 */
  const query = ref("");
  /** 已经提交、真正参与过滤的词 */
  const appliedQuery = ref("");
  const status = ref("all");
  const ascending = ref(false);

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

  const total = computed(() => orders.value.length);
  const shown = computed(() => sorted.value.length);
  const pendingCount = computed(() => orders.value.filter((order) => order.status === "pending").length);

  function submitSearch(): void {
    appliedQuery.value = query.value.trim();
  }

  function setStatus(value: string): void {
    status.value = value;
  }

  function toggleSort(): void {
    ascending.value = !ascending.value;
  }

  function approve(id: string): void {
    const order = orders.value.find((item) => item.id === id);
    if (order) order.status = "approved";
  }

  function remove(id: string): void {
    orders.value = orders.value.filter((item) => item.id !== id);
  }

  return {
    orders,
    query,
    appliedQuery,
    status,
    ascending,
    sorted,
    total,
    shown,
    pendingCount,
    submitSearch,
    setStatus,
    toggleSort,
    approve,
    remove,
  };
});
