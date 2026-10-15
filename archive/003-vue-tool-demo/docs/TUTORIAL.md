# 003 · 工具面板演示（`toolkit.tool()`）教程

> 本教程针对 `cases/003-vue-tool-demo`。这一版回答的是 002 结论的直接推论：**既然注入才可靠，那注入的写法能不能不烦人？**

## 介绍

002 证明「注入行为 = 唯一可靠的触发路径」。但 001 的注入写法是这样：

```ts
const button = ref<HTMLButtonElement | null>(null);
pageelf.useAgentAction(button, { id: "add_todo", primitive: "click", description: "新增待办" });
```

要 `ref`、要写 primitive、要描述参数形状——**函数本身没有被「暴露」这件事的语义**，声明和业务逻辑是分开的两处。存量 Vue 项目照这个改一遍，成本太高。

这一版试了另一种形态：**不声明元素，声明函数**。

```ts
const addTodo = toolkit.tool(
  { id: "add_todo", description: "新增一条待办", params: [{ name: "text", label: "内容" }] },
  (text: string) => {
    todos.push({ id: `t${++seq}`, text, done: false });
  },
);
```

`tool()` 返回一个**功能完全相同**的函数，所以调用方一行都不用改：

```html
<button @click="addTodo(draft)">添加</button>
```

这一版验证到的东西：

1. 右栏按钮 → 调用同一个函数 → 效果与点左栏按钮完全一致（不是 DOM 模拟，是同一份函数的注入）。
2. 右栏面板能**自动**从注册的 meta 渲染出来，不用手写对照表。
3. 两条路径都经过同一个 `dispatch`，可以挂拦截器做日志 / 权限 / 审计。

这一版暴露的问题（下一版要解决）：

- 依然是「每个要暴露的操作都包一层函数」，一个页面几十个操作就是几十处改动。
- 参数是**函数形参**，跟「UI 原子操作」的设想不一致（原子操作应该是对元素做动作，而不是给函数传参）。
- 面板是手写的右栏，不是「模型真的能看到的东西」。

## 快速上手

```bash
pnpm --filter @pageelf/case-003-vue-tool-demo dev      # 打开 /demo/，左右对照着点
pnpm --filter @pageelf/case-003-vue-tool-demo test     # 断言「面板调用 == 界面调用」
pnpm --filter @pageelf/case-003-vue-tool-demo build
```

界面上：左栏是真实的 todo 应用，右栏是根据注册 meta 自动生成的按钮 + 参数输入框，底部是调用日志（标了 `ui` 还是 `panel`）。

## 详细功能

### 1. `tool(meta, fn)`：包一层，用法不变

```ts
export interface ToolMeta {
  id: string;
  description: string;
  params?: ToolParam[];
}

export interface ToolParam {
  name: string;
  label?: string;
  type?: "text" | "number" | "select";
  options?: string[] | (() => string[]);   // 动态选项：随列表变化
  placeholder?: string;
}
```

`options` 可以是函数，所以「某条待办」这种随数据变化的枚举不需要手工同步。

### 2. 统一 dispatch：插入 / 拦截的位置

不管调用来自左栏按钮还是右栏面板，都会走同一个入口：

```ts
toolkit.intercept((call) => {
  // call = { id, args, source: "ui" | "panel" }
  console.log(call.source, call.id, call.args);
});
```

这是将来挂「权限确认 / 审计日志 / 埋点」的地方。注意：**这条路径上没有 DOM**，所以拦截器拿到的是一次函数调用，而不是一次点击——这也是它的局限（见下）。

### 3. 参数是函数形参

`invoke("toggle_todo", ["t3"])` 直接调用业务函数。好处是简单、类型清楚；坏处是把「界面能力」表达成了「函数 API」——模型要先知道 `t3` 是什么，而这需要另一套上下文。004 用元素级声明把这个问题翻过来。

## API 参考

### `createToolkit(): Toolkit`

| 成员 | 签名 | 说明 |
| --- | --- | --- |
| `tool` | `(meta, fn) => fn'` | 登记工具，返回一个转发到 `dispatch` 的同签名函数；id 重复直接抛错 |
| `invoke` | `(id, args?) => unknown` | 面板 / agent 的调用入口，`source = "panel"` |
| `intercept` | `(listener) => () => void` | 订阅每次工具调用，返回取消订阅函数 |
| `tools` | `RegisteredTool[]`（响应式） | 已登记工具 + 各自的调用次数 |
| `log` | `ToolCall[]`（响应式） | 调用日志 |

### `createTodo(toolkit): TodoApi`

普通 Vue todo 逻辑，唯一改造是给 5 个操作套了 `tool()`：`add_todo` / `toggle_todo` / `remove_todo` / `set_filter` / `clear_completed`。其余计算属性（`visible` / `remaining`）与状态（`todos` / `filter`）保持原样。

## 已知限制

- 改造点仍是「每个操作一处」，是否算「负担足够小」还需要和 004 的元素级声明对比。
- 参数枚举（如待办 id）要开发者自己维护 `options` 函数。
- 拦截器里没有「用户意图」信息——因为根本没有元素参与。
- **完全没有接入 core**：这一版的 `registry` / `runtime` 没有用到，是个独立的机制验证。从 004 起才回到 core 上。

## 下一步

`cases/004-vue-element-tools`（把声明从「函数」挪到「元素」，让业务代码零改动）。
