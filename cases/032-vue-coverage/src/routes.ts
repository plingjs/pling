import type { RouteRecordRaw } from "vue-router";
import OrderDetailView from "./components/OrderDetailView.vue";
import EmptyView from "./components/EmptyView.vue";
import OrdersView from "./components/OrdersView.vue";

export const routes: RouteRecordRaw[] = [
  { path: "/", redirect: "/orders" },
  {
    path: "/empty",
    name: "coverage-empty",
    component: EmptyView,
    meta: { title: "空白业务页" },
  },
  {
    path: "/orders",
    name: "orders",
    component: OrdersView,
    meta: { title: "订单列表" },
  },
  {
    path: "/orders/:id",
    name: "order-detail",
    component: OrderDetailView,
    meta: { title: "订单详情" },
  },
];
