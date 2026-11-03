export type OrderStatus = "pending" | "approved" | "rejected";

export interface Order {
  id: string;
  customer: string;
  amount: number;
  status: OrderStatus;
  /** 备注：编辑弹窗里改的就是它（列表里也显示，肉眼能看出「保存生效了没有」） */
  note?: string;
  /** 预计回款日（YYYY-MM-DD）。S6b-1 用它演示「格式约束」 */
  due?: string;
}

const CUSTOMERS = ["ACME", "Globex", "Initech", "Umbrella", "Soylent", "Hooli", "Stark", "Wayne"];
const STATUSES: OrderStatus[] = ["pending", "approved", "rejected"];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "待审批",
  approved: "已通过",
  rejected: "已驳回",
};

export const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "全部状态" },
  ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
];

/** 生成确定性的订单数据（便于测试断言） */
export function makeOrders(count = 42): Order[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    return {
      id: `SO-${1000 + n}`,
      customer: CUSTOMERS[i % CUSTOMERS.length]!,
      amount: 100 + ((i * 137) % 9900),
      status: STATUSES[i % STATUSES.length]!,
    };
  });
}
