# React Todo：从原生控件自动派生动作

056 的 copy-forward。业务仍然是普通 React + `useState` 的 Todo，唯一的区别是：

- **只有输入框**保留 `usePlingTool`（输入类不是「点一下」，必须声明 `fill`）；
- 新增、完成 / 取消完成、删除、清除已完成这些原生 `<button>` 不再声明动作；
- 入口打开 `createPling({ derive: true })`，框架从 DOM 自动认出按钮，并按所在行拼出 `complete@t1`、`remove@t1` 这类 id。

右侧动作测试台会把每条动作标成「声明」或「派生」；`data-pling-ignore` 让测试台自己的按钮不进入清单。

## 跑起来

```bash
pnpm --filter @plingjs/case-057-react-todo-derived dev
```

打开 `/demo/`：

1. 在右侧执行 `composer_text`，参数 `{"text":"写周报"}`；
2. 执行派生出来的 `add`，左侧多一条；新行会自动出现 `complete@t6` / `remove@t6`；
3. 执行 `remove@t2`，效果与点该行删除按钮一致；
4. 在右下角问助手「添加一条「写周报」，然后把「预约牙医」标记完成」。

## 证明什么

- 列表行只需要 `usePlingRecord`，不需要为每行每个按钮写 `usePlingTool`；
- 派生 id 带行身份，危险文案自动标 `danger`，确认闸门不会被绕过；
- 显式声明永远覆盖派生；`data-pling-ignore` 可以整块排除；
- 动态出现的按钮会被 MutationObserver 接住；
- React 与 Vue 复用 `@plingjs/dom` 的同一套派生规则，动作契约一致；
- StrictMode 下不会重复派生或重复提交。

## 命令

```bash
pnpm --filter @plingjs/case-057-react-todo-derived test
pnpm --filter @plingjs/case-057-react-todo-derived typecheck
pnpm --filter @plingjs/case-057-react-todo-derived build
```
