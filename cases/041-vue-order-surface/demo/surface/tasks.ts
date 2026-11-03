import type { SurfaceDescription } from "@plingjs/surface";

export interface PendingOrder {
  id: string;
  customer: string;
  amount: number;
}

const text = (value: unknown): string => (typeof value === "string" ? value : String(value ?? ""));
const number = (value: unknown): number => (typeof value === "number" ? value : Number(value) || 0);

/** 外部 Agent 只读页面契约：从 records 里算目标，不碰 DOM。 */
export function highestPending(description: SurfaceDescription): PendingOrder | null {
  let best: PendingOrder | null = null;
  for (const record of description.context.records) {
    if (text(record.fields["状态"]) !== "待审批") continue;
    const candidate = {
      id: record.id,
      customer: text(record.fields["客户"]),
      amount: number(record.fields["金额"]),
    };
    if (!best || candidate.amount > best.amount) best = candidate;
  }
  return best;
}

export function shownOrders(description: SurfaceDescription): number {
  const list = description.context.state.list;
  if (!list || typeof list !== "object" || Array.isArray(list)) return description.context.records.length;
  return number((list as Record<string, unknown>).shown);
}
