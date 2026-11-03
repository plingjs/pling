# useAgentStoreState()

Pinia / Vuex 的状态视图入口。底层调用 `useAgentState()`，共享同一套只读、有界序列化与生命周期规则。

## 签名

```ts
type AgentStoreRead<S extends object> = readonly string[] | ((store: S) => unknown);

function useAgentStoreState<S extends object>(
  key: string,
  store: S,
  read: AgentStoreRead<S>,
  options?: AgentStateOptions | string,
): () => void;
```

```ts
interface AgentStateOptions {
  description?: string;
}
```

## 字段数组

```ts
useAgentStoreState("todo", store, ["query", "filter", "counts"]);
```

读取规则：

| store 形状 | 顺序 |
| --- | --- |
| Pinia | store 上的 state / getter |
| Vuex | `store.state` → `store.getters` |

Vuex 同名 key 时 state 优先。字段不存在会在注册时抛出：

```text
pling: useAgentStoreState("todo") 找不到字段 "filtter"。Pinia 请从 state / getter 里挑；Vuex 请从 state / getters 里挑；需要换算或嵌套取值时改用 selector。
```

字段数组不支持嵌套路径。嵌套结构请用 selector。

## selector

```ts
useAgentStoreState("orders", store, (s) => ({
  status: s.status,
  query: s.appliedQuery,
  order: s.ascending ? "金额升序" : "金额降序",
  shown: s.shown,
  total: s.total,
}));
```

selector 每个快照执行一次，应保持无副作用且便宜。返回值进入 `sanitizeState()`：
深度 3 / 数组 5 / 字段 12 / 字符串 200，可通过 `createRegistry({ stateLimits })` 调整。

## 生命周期

| 调用位置 | 注销时机 |
| --- | --- |
| 组件 `setup()` / `effectScope` | 随 scope 自动注销 |
| `app.runWithContext()` | 不自动注销，活到应用结束 |

调用返回 `off()` 可提前注销。同一个 `key` **不能重复注册**：后一次注册会抛
`DUPLICATE_STATE_KEY`，避免不同组件抢同一组状态却悄悄覆盖。切换 Pinia / Vuex 等后端时，
先 `off()` 前一组，或让声明它的组件卸载；组件级声明会随组件卸载干净。

## 只读

没有写入口。状态视图不能修改 store；写操作必须声明为 `v-tool` / `useAgentTool`，
经过权限、确认与审计。

## 依赖

`@plingjs/vue` 不依赖 `pinia` 或 `vuex`。识别只基于结构：
Pinia 的字段在 store 上，Vuex 的字段在 `state` / `getters` 上。

## 案例

`cases/039-vue-store-state`：同一套 Todo 分别跑 Pinia 与 Vuex。
