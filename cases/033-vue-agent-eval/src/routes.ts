import type { RouteRecordRaw } from "vue-router";
import OrderDetailView from "./components/OrderDetailView.vue";
import OrdersView from "./components/OrdersView.vue";

export const routes: RouteRecordRaw[] = [
  { path: "/", redirect: "/orders" },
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
