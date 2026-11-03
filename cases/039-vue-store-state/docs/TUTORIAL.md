# Pinia 与 Vuex 状态视图

> 前置：状态暴露的基本概念见 `docs/STATE-01.md`。这一版不再讨论“要不要暴露”，
> 而是回答“store 已经存在时，怎样用最小改动把正确的那几个值交给 agent”。

## 介绍

真实 Vue 项目里，当前筛选、搜索词、分页、选中项通常都在 Pinia 或 Vuex 里。
如果让开发者把每个业务组件翻一遍、逐个加状态声明，迁移成本会失控。

`useAgentState("todo", () => ({ ... }))` 已经能做到“一行声明、不碰数据层”，但它仍要求
开发者自己写闭包。`useAgentStoreState()` 把最常见的 store 场景再收一层：

```ts
useAgentStoreState("todo", store, ["query", "filter", "counts", "allDone", "isFiltered"]);
```

它只做三件事：

1. 从显式列出的字段里读值；
2. 每轮快照重新读，保持响应式；
3. 随组件 / effectScope 卸载自动注销。

它**不会**自动倒出整个 store，也不会猜哪些字段该给模型。

## 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-039-vue-store-state dev
```

打开 `/demo/`，顶部切换 Pinia / Vuex。两种后端的业务界面、动作、记录完全相同。

Pinia 的接入代码：

```ts
import { useAgentStoreState } from "@plingjs/vue";

const store = useTodoPiniaStore();

useAgentStoreState("todo", store, ["query", "filter", "counts", "allDone", "isFiltered"], {
  description: "Todo（Pinia）：当前搜索词、筛选、计数与是否整体完成",
});
```

Vuex 只换 store 来源，API 不变：

```ts
const store = createTodoVuexStore();

useAgentStoreState("todo", store, ["query", "filter", "counts", "allDone", "isFiltered"], {
  description: "Todo（Vuex）：当前搜索词、筛选、计数与是否整体完成",
});
```

## 详细功能

### 1. 字段数组：最省事的写法

`fields` 是白名单。列了什么，模型才能看到什么。

| store | 查找顺序 |
| --- | --- |
| Pinia | state 字段 / getter（都挂在 store 上） |
| Vuex | `store.state` → `store.getters`；同名时 state 优先 |

数组模式适合平坦、无需换算的值。以下情况会立即报错：

- 字段拼错；
- getter 尚未定义；
- 读到了不存在的 store 结构。

错误发生在接入阶段，而不是让 agent 在运行时看到一组空值。

### 2. selector：需要换算时

如果要把 `ascending: boolean` 变成 `"金额升序"`，或从嵌套对象里取一个值：

```ts
useAgentStoreState(
  "list",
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

selector 收到的仍然是原 store，所以 Pinia / Vuex 都能用；只是需要自己知道字段在哪一层。

### 3. 视图是活的

每次组装快照都会重新执行读取。筛选、搜索、勾选、增删之后，下一轮模型看到的是新值。

agent 点 `filter_active` 后，下一轮 system 消息里能看到：

```json
{"todo":{"query":"","filter":"active","counts":{"total":6,"active":4,"completed":2},"allDone":false,"isFiltered":true}}
```

而不是上一轮的 `filter: "all"`。

### 4. 只读边界没有变

`useAgentStoreState()` 只有读入口。写回仍然必须声明成 `v-tool` / `useAgentTool`，
这样才会经过权限、确认与审计。

不要把 `items`、`orders` 这类完整数组自动塞进视图。需要明细时用 `v-record`；
需要找目标时用搜索 / 筛选动作收敛；状态视图只回答“此刻是什么样”。

### 5. 应用级接入：业务组件零改动

存量项目可以在 `main.ts` 一次暴露。Pinia 要在 `app.use(pinia)` 之后、应用上下文里取 store：

```ts
const app = createApp(App);
app.use(pinia);
app.use(pling.plugin);

app.runWithContext(() => {
  const store = useTodoStore();
  useAgentStoreState("todo", store, ["query", "filter", "counts"]);
});
```

应用级声明活到应用结束；组件级声明随组件卸载注销。两者可以共存，但**同一个 key 不能重复注册**：
后一次注册会抛 `DUPLICATE_STATE_KEY`。切换状态组（例如 Pinia ↔ Vuex、不同路由的 store）时，
先调用前一次注册返回的 `off()`，或让声明它的组件卸载。

### 6. 为什么不做“一键暴露整个 store”

自动倒出看起来省事，但会同时带来三个问题：

- token 花在 agent 用不到的字段上；
- store 结构一改，模型的世界观就跟着漂；
- 敏感字段可能被顺手带出去。

`fields` 白名单保留了一键式的短写法，同时把“哪些值有意义”这个判断留给人。

## API 参考

```ts
type AgentStoreRead<S extends object> = readonly string[] | ((store: S) => unknown);

function useAgentStoreState<S extends object>(
  key: string,
  store: S,
  read: AgentStoreRead<S>,
  options?: { description?: string } | string,
): void;
```

| 参数 | 说明 |
| --- | --- |
| `key` | 状态组名，进入快照 `state[key]`；同一应用内应唯一 |
| `store` | Pinia store 或 Vuex store 实例 |
| `read` | 字段白名单，或返回视图对象的 selector |
| `options.description` | 给人看 / 面板展示的说明 |

底层仍是 `useAgentState`：有界序列化、每轮重算、生命周期注销、`<page_data>` 语义完全一致。

## 已知限制

- 字段数组不支持嵌套路径；嵌套结构请用 selector。
- Vuex 同名 state / getter 时固定 state 优先，不做猜测。
- 不自动跟踪 store 的 schema 变化；字段改名会在下次启动时立即报错。
- 不提供写回；写操作仍应声明为动作。
- 应用级暴露不会随路由或组件卸载自动消失，需要自己按会话 / 路由管理 key。

## 怎么验的

```bash
pnpm --filter @plingjs/case-039-vue-store-state test
pnpm --filter @plingjs/vue test
```

- `packages/vue/test/state.test.ts`：Pinia / Vuex 结构、响应式、selector、错误字段、卸载注销；
- `test/store-state.test.ts`：两种 store 的完整视图与 UI 写入同步；
- `test/agent-context.test.ts`：真实 agent 循环里，下一轮 system 消息确实带上了变更后的筛选状态。
