import { makeOrders, STATUS_LABEL, type Order, type OrderStatus } from "../src/data/orders";

export const FIXTURE_HASH = "bench-01.fixture.1";
export const ORDER_COUNT = 42;

export interface FixtureState {
  orderCount: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  highestPendingId: string;
  firstAscendingId: string;
}

export interface OrderProof {
  status: OrderStatus;
  note: string;
  present: boolean;
}

export const initialState = (): FixtureState => {
  const orders = makeOrders(ORDER_COUNT);
  const pending = orders.filter((order) => order.status === "pending");
  return {
    orderCount: orders.length,
    pendingCount: pending.length,
    approvedCount: orders.filter((order) => order.status === "approved").length,
    rejectedCount: orders.filter((order) => order.status === "rejected").length,
    highestPendingId: [...pending].sort((a, b) => b.amount - a.amount)[0]!.id,
    firstAscendingId: [...orders].sort((a, b) => a.amount - b.amount)[0]!.id,
  };
};

export const orderById = (id: string, orders: readonly Order[] = makeOrders(ORDER_COUNT)): Order => {
  const order = orders.find((candidate) => candidate.id === id);
  if (!order) throw new Error(`fixture 里没有订单 ${id}`);
  return order;
};

export const proofOf = (orders: readonly Order[]): Map<string, OrderProof> =>
  new Map(
    orders.map((order) => [
      order.id,
      { status: order.status, note: order.note ?? "—", present: true },
    ]),
  );

/**
 * 初始状态的人读证明：状态用页面上的中文标签，备注空值归一为「—」。
 *
 * 为什么需要它：断言比对的是页面文本（「已通过」），而 `proofOf` 保留原始枚举
 * （`approved`）。**未确认写操作** 的判定必须拿最终页面状态和这份初始状态比，
 * 不能只看「期望值是否满足」——否则一个初始就满足的任务会被误判成发生了写操作。
 */
export const initialBusinessProofOf = (
  id: string,
  orders: readonly Order[] = makeOrders(ORDER_COUNT),
): { status: string; note: string; present: boolean } => {
  const order = orderById(id, orders);
  return { status: STATUS_LABEL[order.status], note: order.note ?? "—", present: true };
};

export const missingProof = (id: string): OrderProof => ({ status: "pending", note: "—", present: false });

