# React 自动派生

## 1. 介绍

056 里每个可操作元素都写了 `usePlingTool`。这已经比手写一套 agent 工具简单，但列表一长，
声明量仍然是 `O(行 × 每行的动作)`：5 行待办就要写 10 个行内动作。

057 验证另一条路径：**原生按钮不写声明，框架自己从 DOM 派生。**

```tsx
// 056：每个按钮一个 hook
const removeRef = usePlingTool<HTMLButtonElement>({
  id: `remove@${todo.id}`,
  desc: `删除待办：${todo.text}（不可逆）`,
  kind: "danger",
});
return <button ref={removeRef} onClick={() => onRemove(todo.id)}>删除</button>;

// 057：按钮保持普通 React，框架派生出 remove@t1
return <button onClick={() => onRemove(todo.id)} aria-label="删除">×</button>;
```

输入类仍然需要声明：`<input>` 不是「点一下」，而是 `fill` 原语，还要说明「填什么」。
所以本案例保留了一个 `composer_text`，其余动作全部派生。

## 2. 快速开始

```bash
pnpm --filter @plingjs/case-057-react-todo-derived dev
```

打开 `/demo/`。右侧动作测试台里：

- `composer_text` 标「声明」；
- `add`、`complete@t1`、`remove@t1`、`clear` 等标「派生」；
- 每行 id 都带记录 id，模型不需要靠「第几个删除按钮」猜。

先执行 `composer_text` 填 `{"text":"写周报"}`，再执行 `add`，列表会多一条；
新行的 `complete@t6` / `remove@t6` 会在下一轮扫描里出现。

## 3. 接入只有一行

```tsx
// demo/main.tsx
const pling = createPling({
  derive: true,
  agent: { config: { limits: { maxTurns: 100 } } },
});
```

React 侧不需要额外插件或指令。`derive: true` 会创建派生器，监听 DOM 变化并登记动作。
默认扫描 `document.body`；如果页面里有不希望被扫描的第三方挂件，可以显式给范围：

```tsx
const pling = createPling({
  derive: { root: document.querySelector("#root")! },
});
```

Vue 的默认范围是 `app.mount()` 的容器；React 没有统一的挂载钩子，所以默认是 `body`。
需要更严格的范围时，用 `derive.root` 指定。

## 4. 记录行：`usePlingRecord`

派生器靠记录元素拼行身份：

```tsx
function TodoRow({ todo }: { todo: Todo }) {
  const record = usePlingRecord({ data: todo, label: `待办：${todo.text}` });
  return (
    <li ref={record}>
      <button aria-label={todo.done ? "取消完成" : "标记完成"}>…</button>
      <span>{todo.text}</span>
      <button aria-label="删除">×</button>
    </li>
  );
}
```

于是按钮被派生成：

```text
complete@t1   标记完成
cancel@t2     取消完成（t2 初始已完成）
remove@t1     删除
```

记录本身只提供只读字段，不产生动作；写操作仍然只能走按钮 / 显式动作。

## 5. 派生规则

### 5.1 候选元素

只认原生、点击行为可靠的元素：

```text
button
a[href]
input[type=submit|button|reset]
```

**不认** `[role="button"]`。在 `<div role="button">` 上调用 `el.click()` 可能不报错也不做事，
静默失效的动作比没有动作更危险。

### 5.2 id 与说明

| 来源 | 规则 |
| --- | --- |
| 文案 | `aria-label` → `title` → 可见文本 → `value` → `name` / `id` |
| 动词 | 词表首个命中胜：删除→`remove`、保存→`save`、完成→`complete`、取消→`cancel`… |
| 行身份 | 最近的 `usePlingRecord` / `v-record` 元素 → `remove@t1` |
| 说明 | `点击「删除」`，只保留文案本身 |
| 危险 | 命中删除 / 清除 / 清空 / 重置等词表 → `kind: "danger"` |

id 分配一次后保持稳定：文案从「全部完成」变成「全部取消」时只刷新说明，不换 id。

### 5.3 显式声明优先

同一个元素如果已经有 `usePlingTool` / `v-tool`，派生器会跳过它，不会出现两个动作：

```tsx
const remove = usePlingTool<HTMLButtonElement>({
  id: "declared_remove",
  desc: "删除当前记录",
});
return <button ref={remove}>删除</button>;
```

列表里只有 `declared_remove`，没有 `remove`。

**容器上的动作不牵连子树**：给 `<ul>` 声明一个「重排」动作，不会让里面的行按钮消失。
要整块排除，用 `data-pling-ignore`。

### 5.4 整块排除

```tsx
<aside data-pling-ignore>
  <button>演示控制台</button>
</aside>
```

派生器、覆盖率扫描和遮挡判定都会跳过这个子树。框架自己的浮窗带 `data-pling-ui`，同样不会被派生。

## 6. 执行与调试

```ts
const pling = usePling();
pling.derived()?.ids();    // ['add', 'complete@t1', 'remove@t1', …]
pling.derived()?.sync();   // 手动全量重扫（幂等）
pling.derived()?.stop();   // 停掉监听并注销全部派生动作
```

没有配置 `derive` 时 `pling.derived()` 是 `null`。

元素上会写 `data-pling-derived="remove@t1"`，用于 devtools 和测试断言。
「这个元素被显式声明过」「这个元素是一条记录」只记在内存的 `WeakSet` / `WeakMap` 里，
不写进 DOM，避免影响 SSR、快照测试和用户样式。

## 7. 与 Vue 的一致性

派生器已经下沉到 `@plingjs/dom`，Vue 的 `v-tool` / `v-record` 与 React 的
`usePlingTool` / `usePlingRecord` 共用同一套：

- 候选选择器、文案取值、动词词表；
- 行身份、危险词表、显式声明让路；
- `data-pling-ignore` / `data-pling-ui` 排除；
- MutationObserver 微任务合批。

案例测试里同一份 DOM 在 React / Vue 上得到同一组 `remove@t1`、`complete@t1` 及相同动作契约。

## 8. API 参考

### `createPling(options)` 的 `derive`

| 值 | 说明 |
| --- | --- |
| `true` | 使用默认规则；React 默认扫描 `document.body` |
| `{ root, selector, danger, skip, observe, onWarn }` | 细调扫描范围与规则 |
| 省略 / `false` | 关闭自动派生 |

### `DeriveOptions`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `root` | `Element \| Document \| null \| (() => …)` | `document.body` | 扫描范围 |
| `selector` | `string` | 原生按钮选择器 | 候选集 |
| `danger` | `RegExp \| false` | 内置危险词表 | 关掉危险文案启发 |
| `skip` | `(el) => boolean` | — | 追加排除规则 |
| `observe` | `boolean` | `true` | 是否监听 DOM 变化 |
| `onWarn` | `(message) => void` | `createPling` 的 `onWarn` | 开发期告警 |

### `pling.derived()`

返回 `DeriveController | null`：

| 方法 | 说明 |
| --- | --- |
| `ids()` | 当前派生动作 id，按 DOM 顺序 |
| `sync()` | 全量重扫，幂等 |
| `stop()` | 停掉监听并注销全部派生动作 |

## 9. 已知限制

- 只派生「点一下」；输入、选择、拖拽、上传不派生；
- 只认原生元素，不认组件库的假按钮和 `[role="button"]`；
- 派生说明比手写薄：`点击「删除」` 不会告诉你「不可逆」；
- 危险词表会误伤，例如「清空搜索」；
- 文案会变时 id 不变，但说明会跟着变；
- 不进入 iframe / shadow DOM；
- 默认扫描 `document.body` 的 React 项目，建议用 `derive.root` 收紧范围。

## 10. 验证

```bash
pnpm --filter @plingjs/case-057-react-todo-derived test
pnpm --filter @plingjs/case-057-react-todo-derived typecheck
pnpm --filter @plingjs/case-057-react-todo-derived build
```

测试覆盖：派生 id / 危险标记、填值后执行 `add`、删除与勾选、动态新增行、
`data-pling-ignore`、显式声明优先、StrictMode 去重，以及 React / Vue 一致性。
