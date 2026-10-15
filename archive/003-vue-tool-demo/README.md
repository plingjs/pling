# 003 · Vue 工具面板演示

> 由 `cases/001-m1-core-vue` 复制而来（copy-forward）。
> 一个「左栏真实功能 / 右栏工具按钮」的 demo——两边调用**同一份函数**（未来就是 agent 的 tool）。

## 它验证什么

- 右栏按钮点击 → 调用一个函数 → 效果与点左栏按钮**完全一致**（不是 DOM 模拟，是同一份函数的注入）。
- 开发者负担**接近零**：普通函数包一层 `toolkit.tool(meta, fn)`，用法不变。
- 统一**插入 / 拦截**：无论来自界面还是面板，调用都经过同一个 `dispatch`，可挂拦截器做日志 / 权限 / 审计。

## 开发者体验

```ts
const toolkit = createToolkit();

const addTodo = toolkit.tool(
  { id: "add_todo", description: "新增一条待办", params: [{ name: "text", label: "内容" }] },
  (text: string) => {
    todos.push({ id: nextId(), text, done: false });
  },
);
// 用法和普通函数一样：
// <button @click="addTodo(draft)">
```

右栏 `ToolPanel.vue` **自动**根据注册的 `meta` 渲染按钮与参数输入，无需手工维护一张对照表。

## 运行

```bash
pnpm dev      # 打开 /demo/，左右对照着点
pnpm test     # 断言「面板调用 == 界面调用」
pnpm build    # 生产构建
```

## 文件

- `src/toolkit/registry.ts` —— `createToolkit()`：tool / invoke / intercept
- `src/toolkit/types.ts` —— ToolMeta / ToolParam / ToolCall
- `src/todo/createTodo.ts` —— 普通 Vue 业务逻辑（唯一改造：用 `tool()` 包一层）
- `src/components/TodoApp.vue` —— 左栏真实功能
- `src/components/ToolPanel.vue` —— 右栏自动生成的工具面板 + 调用日志
- `demo/` —— 两栏布局入口
- `test/toolkit.test.ts` —— 两条路径效果一致的断言
