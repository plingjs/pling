# 案例 039 · Pinia / Vuex 状态视图

**一句话**：同一套 Todo 业务分别跑在 Pinia 与 Vuex 上；接入 agent 时只多一处
`useAgentStoreState("todo", store, [...字段])`。模型看到的是显式挑出的只读视图，不是整个 store。

页面顶部的 Pinia / Vuex 标签用于切换状态后端。两种实现共用全部业务组件、`v-tool` 与
`v-record`；区别只在 store 与那几行字段选择。

## 跑起来

```bash
pnpm install
cp .env.example .env.local                                  # 想用真模型就填 VITE_AGENT_*，再重启
pnpm --filter @plingjs/case-039-vue-store-state dev         # 打开 /demo/
pnpm --filter @plingjs/case-039-vue-store-state test        # 10 passed，2 个真模型用例默认跳过
```

## 接入差异

Pinia：

```ts
const store = useTodoPiniaStore();

useAgentStoreState("todo", store, ["query", "filter", "counts", "allDone", "isFiltered"], {
  description: "Todo（Pinia）：当前搜索词、筛选与计数",
});
```

Vuex：

```ts
const store = createTodoVuexStore();

useAgentStoreState("todo", store, ["query", "filter", "counts", "allDone", "isFiltered"], {
  description: "Todo（Vuex）：当前搜索词、筛选与计数",
});
```

字段数组的取值规则：

- Pinia：从 store 的 state / getter 上读；
- Vuex：先找 `store.state`，再找 `store.getters`；同名时 state 优先；
- 需要改名、换算或嵌套取值时，把字段数组换成 `(store) => ({ ... })`；
- 字段不存在会在接入期直接报错，避免模型长期看到一组空值。

## 验证点

- `test/store-state.test.ts`：两种 store 的初始视图、响应式更新、写入后计数与 `v-record` 同步、卸载注销；
- `test/agent-context.test.ts`：agent 点完「未完成」筛选后，下一轮 system 消息里的状态真的从 `all` 变成 `active`；
- 视图只有 5 个键，没有 `items` 明细——防止把整个 store 倒进上下文。

教程见 `docs/TUTORIAL.md`；对外用法见文档站 `website/vue/state-exposure.md`。
