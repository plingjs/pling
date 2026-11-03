import { reactive } from "vue";

export type OrderStatus = "pending" | "processing" | "shipped";

export interface Order {
  id: string;
  customer: string;
  amount: number;
  status: OrderStatus;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "待处理",
  processing: "处理中",
  shipped: "已发货",
};

export const STATUS_OPTIONS: readonly OrderStatus[] = ["pending", "processing", "shipped"];

const SEED: readonly Order[] = [
  { id: "SO-1001", customer: "华远科技", amount: 3200, status: "pending" },
  { id: "SO-1002", customer: "星河零售", amount: 8800, status: "processing" },
  { id: "SO-1003", customer: "白鲸物流", amount: 5600, status: "shipped" },
  { id: "SO-1004", customer: "青禾食品", amount: 1200, status: "pending" },
];

export const orders = reactive<Order[]>(SEED.map((order) => ({ ...order })));

export function findOrder(id: string): Order | undefined {
  return orders.find((order) => order.id === id);
}

export function resetOrders(): void {
  orders.splice(0, orders.length, ...SEED.map((order) => ({ ...order })));
}
