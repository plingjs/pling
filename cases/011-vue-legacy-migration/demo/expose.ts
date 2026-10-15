import { useAgentState } from "@pageelf/vue";
import { useOrderStore } from "../src/stores/orderStore";

/**
 * ★ 迁移的「状态暴露」全部就是这一段。
 *
 * 存量项目的「当前筛选 / 搜索词 / 排序」都在 store 里，散不到组件上；逐个组件加声明是不可接受的侵入。
 * `app.runWithContext()` 让 `useAgentState` 能在应用级拿到 pageelf 与 pinia，
 * 所以只要在启动处写一次 —— **任何业务组件都不用改**。
 *
 * 只挑对 agent 有意义的那几个值，不要整个 store 倒进上下文（取舍见 docs/STATE-01.md）。
 * 它活在应用级，随应用结束，不随组件卸载 —— 本来也就该这样。
 */
export function exposeOrderState(): void {
  const order = useOrderStore();
  useAgentState(
    "list",
    () => ({
      status: order.status,
      query: order.appliedQuery,
      order: order.ascending ? "金额升序" : "金额降序",
      shown: order.shown,
      total: order.total,
    }),
    { description: "订单列表当前的筛选 / 搜索 / 排序，以及筛剩几条、共几条" },
  );
}
