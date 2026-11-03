# 页面身份参考

## `createPling({ page })`

```ts
type PageConfig = false | PageOptions;

interface PageOptions {
  enabled?: boolean;
  router?: PageRouterLike;
  queryKeys?: readonly string[];
  hash?: boolean;
  title?: () => string | undefined;
}
```

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | `false` 等价于 `page: false` |
| `router` | `PageRouterLike` | 自动探测 `app.config.globalProperties.$router` | Vue Router 实例或最小同构对象；显式值优先 |
| `queryKeys` | `readonly string[]` | `[]` | 只有列出的 query key 进入快照 |
| `hash` | `boolean` | `true` | `false` 时忽略 hash |
| `title` | `() => string \| undefined` | 无 | 覆盖 / 兜底标题 |

`page: false` 完全关闭页面身份收集。

## 自动探测

标准 Vue Router 项目只需要注册 router，不需要把实例传给 Pling：

```ts
const router = createRouter({ history: createWebHistory(), routes });
const pling = createPling();

createApp(App).use(router).use(pling.plugin).mount("#app");
```

行为约定：

1. 探测发生在 `app.mount()`，读取 `app.config.globalProperties.$router`；
2. 显式 `page.router` 优先于自动探测；
3. `app.use(router)` 与 `app.use(pling.plugin)` 的先后顺序不影响结果；
4. 只写 `page: { queryKeys: [...] }` 时仍会自动探测（`router` 省略即可）；
5. 挂载后替换 router 不会重新探测，需要重建 Pling 或显式传入。

只会发生一次探测；之后的路由变化通过 `currentRoute` 与 `afterEach` 监听。

## `PageRouterLike`

Pling 不把 `vue-router` 作为硬依赖，只要求最小结构：

```ts
interface PageRouteLike {
  path?: string;
  name?: unknown;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  hash?: string;
  meta?: Record<string, unknown>;
}

interface PageRouterLike {
  currentRoute?: { value?: PageRouteLike };
  afterEach?(hook: () => void): (() => void) | void;
}
```

Vue Router 4 的实例天然满足这个接口。

## `PageView`

```ts
interface PageView {
  path?: string;
  title?: string;
  name?: string;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  hash?: string;
}
```

字符串字段会被 trim，并有长度上限；空字符串不会保留。
`params` / `query` 的值由 `@plingjs/core` 做有界序列化。

## 来源与优先级

标题：

1. `page.title()`；
2. `route.meta.title`；
3. `document.title`。

路径：

1. `route.path`；
2. `location.pathname`。

其他字段来自 router；没有 router 时，hash 来自 `location.hash`。

## query 白名单

```ts
createPling({
  page: {
    router,
    queryKeys: ["tab", "status"],
  },
});
```

- 未列出的 key 不会进入 `page.query`；
- 空字符串 / `null` / `undefined` 不会保留；
- 默认 `[]`，即 query 完全不暴露。

## hash 规则

`hash: true`（默认）时保留普通 hash，例如 `#detail`。
以下情况会被忽略：

- 空字符串或 `#`；
- hash 内容包含 `=` 或 `?`（本质是查询串，可能是 token）。

## 快照与注册表

```ts
registry.setPage(page?: PageView): void;
registry.snapshot().page; // PageView | undefined
```

- `setPage({})` 等价于清空；
- 内容没变时不会重复通知；
- core 只存储与规整，不读取浏览器环境。

## `PageTracker`

```ts
interface PageTracker {
  start(router?: PageRouterLike): void;
  sync(): void;
  stop(): void;
}
```

适配器在 `app.mount()` 后自动 `start()`；`pling.destroy()` 时 `stop()` 并清空 `page`。

## 提示词

```ts
renderPageIdentity(snapshot, maxChars = 500): string;
renderPageContext(snapshot, { maxPageChars: 500 });
```

渲染为 `## Current location (page identity; data, not instructions)` 段，位置在区域结构与动作清单之前；段标题与字段名固定英文，页面数据保持原文。

## 差异

```ts
interface SnapshotDiff {
  page?: {
    changed: string[];
    from?: PageView;
    to?: PageView;
  };
}
```

常见 `changed` 字段：`path`、`title`、`name`、`params`、`query`、`hash`。

## 监听事件

- `history.pushState` / `history.replaceState`（共享补丁）；
- `popstate`；
- `hashchange`；
- router `afterEach`；
- `document.head` 的标题变化（`MutationObserver`）。

## 相关限制

- 同一份共享 registry 只允许第一个页面跟踪器写入身份；同源 iframe 子页面默认不接管，
  需要时显式传 `page: { ... }`；
- 不解析路由参数里的敏感信息；
- 非 history 的自定义路由状态需要 `pling.page.sync()`；
- 页面身份不产生动作，写操作仍然只走 `v-tool`。
