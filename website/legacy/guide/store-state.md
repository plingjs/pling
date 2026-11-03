# Pinia / Vuex：让 agent 看到 store 的当前视图

动作回答“能点什么”，记录回答“这一行是什么”，状态回答“**页面此刻是什么样**”。
如果当前筛选、搜索词、分页只存在 store 里，模型看不到它们，就会反复做无效操作：
列表明明已经筛成 0 行，它还在继续缩小范围，最后得到 `ACTION_NOT_FOUND`。

`useAgentStoreState()` 是给 Pinia / Vuex 的轻量入口。它不要求改 store、不要求改模板，
也不把整个 store 倒进上下文。

## 最短用法

```ts
import { useAgentStoreState } from "@plingjs/vue";

const todos = useTodoStore();

useAgentStoreState("todo", todos, ["query", "filter", "counts", "allDone", "isFiltered"], {
  description: "Todo：当前搜索词、筛选、计数与是否整体完成",
});
```

模型下一轮会看到：

```json
<page_data>{"todo":{"query":"","filter":"active","counts":{"total":6,"active":4,"completed":2},"allDone":false,"isFiltered":true}}</page_data>
```

`fields` 是白名单：列了什么，模型才能看到什么。`items` 明细不会自动出现；需要逐行数据时用
[`v-record`](/guide/concepts)。

## Pinia / Vuex 的取值规则

```ts
// Pinia：state 字段和 getter 都直接挂在 store 上
useAgentStoreState("todo", piniaStore, ["query", "filter", "counts"]);

// Vuex：先找 state，再找 getters
useAgentStoreState("todo", vuexStore, ["query", "filter", "counts"]);
```

| store | 查找顺序 |
| --- | --- |
| Pinia | store 上的 state / getter |
| Vuex | `store.state` → `store.getters`；同名时 state 优先 |

字段写错、getter 不存在，会在**接入阶段**直接报错，不会让模型长期看到一组空值。

## 需要换算时：selector

要把布尔值变成人话，或从嵌套对象里取值，第三参改成函数：

```ts
useAgentStoreState(
  "orders",
  orderStore,
  (store) => ({
    status: store.status,
    query: store.appliedQuery,
    order: store.ascending ? "金额升序" : "金额降序",
    shown: store.shown,
    total: store.total,
  }),
  { description: "订单列表当前的筛选 / 搜索 / 排序" },
);
```

selector 收到的仍是原 store，因此 Pinia / Vuex 都能用。

## 为什么不自动暴露整个 store

“一键倒出”看起来省事，实际代价是：

- token 花在 agent 一辈子用不到的字段上；
- store 结构一改，模型的世界观跟着漂；
- 敏感值可能被顺手带进提示词。

因此 Pling 刻意保留 `fields` 白名单：写法很短，但“哪些值对 agent 有意义”仍由人拍板。

## 生命周期与应用级接入

在组件 `setup()` 里调用时，状态随组件卸载自动注销。切换路由或切换后端（例如 Pinia / Vuex 标签）不会留下幽灵状态。

存量项目也可以在 `main.ts` 一次暴露，业务组件零改动：

```ts
const app = createApp(App);
app.use(pinia);
app.use(pling.plugin);

const off = app.runWithContext(() => {
  const store = useTodoStore();
  return useAgentStoreState("todo", store, ["query", "filter", "counts"]);
});
```

应用级声明默认活到应用结束；`runWithContext` 会带回注销函数，按路由切换状态组时调用
`off()` 即可，不必靠不断换 key。

## 只读边界

`useAgentStoreState()` 只有读取入口。写回仍然要声明成动作（`v-tool` / `useAgentTool`），
这样才会经过权限、确认闸门与审计。

## 完整案例

`cases/039-vue-store-state` 用同一套 Todo 业务分别跑 Pinia 与 Vuex：

```bash
pnpm --filter @plingjs/case-039-vue-store-state dev
pnpm --filter @plingjs/case-039-vue-store-state test
```

页面顶部可以切换两种 store；业务组件、`v-tool`、`v-record` 完全复用。

参数细节见[参考：useAgentStoreState](/reference/store-state)。
