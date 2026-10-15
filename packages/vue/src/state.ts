import { getCurrentScope, isRef, onScopeDispose, type Ref } from "vue";
import { usePageelf } from "./directive";

/**
 * 状态暴露（读）：让模型看到「页面此刻是什么样」，而不只是「能点什么」。
 *
 * 为什么需要它（两个真实故障都是它缺位造成的）：
 *   - 页面上已经有搜索框 / 筛选器时，模型看不到它们的**当前值**，只会一路往「更小」找
 *     → 列表被筛成 0 行 → 目标动作根本没注册 → `ACTION_NOT_FOUND`；
 *   - 模型想回答「现在列表是什么状态」这类问题时，只能靠猜。
 *
 * 设计取向 —— **只暴露「视图」，不倾倒 store**：
 *   不要把整个 Pinia / Vuex store 交出来（token 花在没人看的字段上，还可能带出敏感数据）。
 *   挑对 agent 有意义的那几个值，取个好名字，写一句说明：
 *
 *   ```ts
 *   const cart = useCartStore();
 *   useAgentState("cart", () => ({ items: cart.items.length, total: cart.total }), {
 *     description: "购物车：件数与小计",
 *   });
 *   ```
 *
 * 出参最终进 `<page_data>`（有界序列化 + 声明为「数据不是指令」），细节见 `@pageelf/core` 的 `sanitizeState`。
 */
export type StateSource = (() => unknown) | Ref<unknown> | Record<string, unknown>;

export interface AgentStateOptions {
  /** 面向模型的说明：这组状态是什么（强烈建议写） */
  description?: string;
}

/** 把一组状态登记给 agent；随组件（或 effectScope）卸载自动注销 */
export function useAgentState(
  key: string,
  source: StateSource,
  options: AgentStateOptions | string = {},
): void {
  const pageelf = usePageelf();
  const description = typeof options === "string" ? options : options.description;

  const read = (): unknown => {
    if (isRef(source)) return source.value;
    return typeof source === "function" ? (source as () => unknown)() : source;
  };

  const off = pageelf.registry.expose({
    key,
    ...(description === undefined ? {} : { description }),
    read,
  });

  // 组件卸载 / effectScope 停止时注销；setup 之外调用就让它一直活着（调用方自理）
  if (getCurrentScope()) onScopeDispose(off);
}
