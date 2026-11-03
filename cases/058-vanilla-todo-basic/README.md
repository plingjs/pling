# 058 · 原生 JS Todo 基础接入

`@plingjs/vanilla` 的首个业务案例。Todo 完全用普通 DOM + 本地数组实现，没有 Vue / React：

- 输入框用 `pling.tool({ action: "fill" })`，执行时走共享的 `type` 原语；
- 新增、完成 / 取消、删除、清除已完成用普通 `<button>` + `pling.tool`；
- 每行用 `pling.record`，列表 / 输入区 / 统计区用 `pling.scope`；
- 当前条数、未完成数与每条内容用只读的 `pling.state` 暴露；
- 右侧动作测试台与页面助手共用 `createExecutor` 执行流水线；
- 右下角 `pling.dock()` 是完整问答入口：对话 / 最近操作、确认、人工接力与限额读数全部复用
  `@plingjs/agent`；业务只多一行；
- 打开 `derive: true` 时，显式声明永远压过自动派生，测试台整块不会进入派生。

## 跑起来

```bash
pnpm --filter @plingjs/case-058-vanilla-todo-basic dev
```

打开 `/demo/`：

1. 点右下角「问助手」，说「新增一条写周报」；模型会先填输入框，再提交，左侧真实新增；
2. 说「把预约牙医标记完成」，观察动作高亮与「最近操作」里的参数 / 结果；
3. 点「最近操作」页签可核对每一步；切页签时面板高度不变；
4. 需要模型配置时，复制 `.env.example` 成 `.env.local`；Vite 的 `/llm` 代理会把密钥留在本地；
5. 也可以继续用右侧测试台直接执行 `composer_text` / `composer_submit` / `toggle@t2` / `remove@t2`。

演示入口显式把 `maxTurns` 设为 100（框架与生产默认仍是 10）：

```ts
const pling = createPling({
  agent: { config: { limits: { maxTurns: 100 } } },
});

pling.dock({
  title: "Todo 助手",
  quick: ["新增一条「写周报」", "把「预约牙医」标记完成"],
});
```

## 证明什么

- 内核与 DOM 执行层确实没有框架概念：普通元素也能进入同一份快照；
- 开发者只需要在元素挂载后显式声明，不需要包装组件或改写业务函数；
- 问答入口也只需要一行；会话 / 确认 / 接力 / 观测没有在原生侧复制第二套；
- 动作、记录、区域、只读状态与 Vue / React 适配器共享同一套 core / dom 语义；
- 未注册不兜底；DOM 先于 `createPling` 存在时，显式声明仍能接管派生按钮。

## 命令

```bash
pnpm --filter @plingjs/case-058-vanilla-todo-basic test
pnpm --filter @plingjs/case-058-vanilla-todo-basic typecheck
pnpm --filter @plingjs/case-058-vanilla-todo-basic build
```

完整讲解见 `docs/TUTORIAL.md`。
