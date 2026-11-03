<script setup lang="ts">
import { ActionError } from "@plingjs/core";
import { provideDragSort } from "../composables/drag-sort";
import { useTodos } from "../composables/todos";
import TodoItem from "./TodoItem.vue";

const todos = useTodos();
const { visible, counts, moveTo } = todos;

// 拖拽状态**一份列表一份**：列表组件提供，行组件取用（和 useTodos 同一个套路）。
// 行自己是不知道「别人在哪」的，判断落点需要全局视角，所以放在这里。
const drag = provideDragSort();

/**
 * 排序的 **agent 版**：和拖拽调的是同一个 `moveTo`，所以人和模型排出来的东西一模一样。
 *
 * 为什么挂在列表上、一条动作管全部（`O(1)`），而不是每行一个「上移 / 下移」：
 *   - 行数一多，`O(行 × 2)` 个动作 id 会把上下文吃光（42 行 = 84 个）；
 *   - 「往上挪一位」这种微调，模型要走 N 轮才到位 —— 而一轮往返就是一次钱、一次延迟。
 * 一条「把 X 挪到第 N 位」一步到位，代价只是两个参数。
 *
 * 参数写了 `params`，所以 `run` 收到的是**整包参数**（框架的约定：
 * 写了 params 就把参数对象交给你，没写才是「按原语给那一个值」）。
 */
const reorder = {
  id: "reorder",
  desc: "把某条待办挪到指定位置（position 从 1 开始，1 = 最前面；位置按完整列表算，不受搜索 / 筛选影响）",
  params: [
    { name: "item", label: "哪一条（行数据里的 id，如 t4）" },
    { name: "position", label: "目标位置，从 1 开始（1 = 最前面；超出范围会夹到两头）", type: "number" as const },
  ],
  run: (args: Record<string, unknown>) => {
    const item = String(args.item ?? "").trim();
    const position = Number(args.position);
    if (!todos.items.value.some((todo) => todo.id === item)) {
      // 报错要**可行动**：告诉它现在有哪些 id，模型下一步就能自己改对（而不是瞎试）
      const known = todos.items.value.map((todo) => todo.id).join(" / ");
      throw new ActionError("INVALID_PARAMS", `行数据里没有 id 为「${item}」的待办。当前是：${known}`);
    }
    // 已经在那个位置 = 目标状态已经成立：幂等成功，不打扰模型
    moveTo(item, position);
  },
};
</script>

<template>
  <!-- 一条动作管整张列表；行级的拖拽是人的手势（见 TodoItem 的手柄） -->
  <ul class="list" v-tool="reorder">
    <TodoItem v-for="todo in visible" :key="todo.id" :todo="todo" />
  </ul>

  <p v-if="visible.length === 0" class="list__empty">
    {{ counts.total === 0 ? "还没有待办，上面加一条试试。" : "没有符合当前筛选的待办。" }}
  </p>
</template>

<style scoped>
.list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 380px;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow: auto;
}
.list__empty {
  margin: 0;
  padding: 24px 0;
  color: #94a3b8;
  font-size: 13px;
  text-align: center;
}
</style>
