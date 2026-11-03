# 跨适配器一致性

Pling 为 Vue、React 与原生 JS 分别提供适配器，但它们不是三个框架：

```text
@plingjs/vue ─┐
@plingjs/react ├─▶ @plingjs/core + @plingjs/dom + @plingjs/agent
@plingjs/vanilla ┘
```

执行流水线、参数校验、权限与确认、记录归一化、可见性、派生规则、会话循环和事件流都在共享层。
适配器只负责把各自框架的声明与生命周期翻译成同一份注册表。

**能换的是写法，不能换的是契约。** 同一份业务在不同适配器上，agent 看到的动作形状、记录 id、
错误码、确认请求和流式对话结果必须一致。

## 三端写法对照

| 能力 | Vue | React | 原生 JS |
| --- | --- | --- | --- |
| 元素动作 | `v-tool` | `usePlingTool` ref | `pling.tool(element, options)` |
| 行记录 | `v-record` | `usePlingRecord` ref | `pling.record(element, value)` |
| 区域 | `v-scope` | `usePlingScope` | `pling.scope(element, options)` |
| 只读状态 | `useAgentState` | `usePlingState` | `pling.state(key, source)` |
| 函数级动作 | `useAgentTool` | `useAgentTool` | `pling.action(options)` |
| 问答入口 | `<AgentDock>` | `<AgentDock>` | `pling.dock()` |

API 名字按框架习惯保留。一致性针对行为，不要求三端使用同一种语法。

## 哪些行为必须一致

| 契约 | 断言内容 |
| --- | --- |
| 动作投影 | `id / primitive / description / kind / approval / params / fidelity / source / scope / scopePath / handoff / flowSteps / offscreen` |
| 记录投影 | 记录 id、字段、`recordIds`、总数；同名记录靠 id 区分 |
| 动态列表 | 新增 / 删除 / 勾选后，动作与字段立即跟着变 |
| 未注册 | `ACTION_NOT_FOUND`，没有 DOM 兜底 |
| 不可用 | `ACTION_UNAVAILABLE`，原因来自 native disabled、遮挡或 `available` |
| 参数 | 执行前校验，失败为 `INVALID_PARAMS`，页面零副作用 |
| 危险动作 | 产生同一条 `ConfirmRequest`；拒绝为 `PERMISSION_DENIED` |
| 卸载 | 动作、记录、`data-pling-*` 标记全部清理 |
| 流式对话 | 增量只长一个气泡，`final` 替换，不重复 |
| 取消 | 保留已生成文本，停止运行态，不发假 `error` |
| 动作流水 | 一次动作只有一条 `tool_call` 与一条 `tool_result` |

这些规则由 `cases/059-cross-adapter-contract/test/parity.test.ts` 与 `streaming.test.ts` 钉住。

## 跑一致性回归

```bash
pnpm --filter @plingjs/case-059-cross-adapter-contract test
```

案例在同一份 Todo 数据上分别挂载三端，然后用**同一个** `createExecutor()` 执行，
把三份快照投影成统一结构后逐字段比较。任何适配器私自改变语义都会让测试失败。

```ts
const projection = projectSnapshot(items[0]!.snapshot());
for (const item of items) {
  expect(projectSnapshot(item.snapshot())).toEqual(projection);
}
```

## 用受控模型测问答入口

一致性测试不发真实网络请求，而是注入一个符合 `Llm` 类型的函数：

```ts
import type { Llm } from "@plingjs/core";

let resolveCall!: (value: { content?: string }) => void;

const llm: Llm = (_messages, _tools, options) =>
  new Promise((resolve) => {
    resolveCall = resolve;
    options?.onDelta?.("正在保存");
  });
```

测试可以精确控制增量、完成与取消。`createControlledLlm()` 只存在于 059 案例中，
**不是发布包 API**；你可以按自己的测试框架写一个等价实现。

## 什么时候需要单独跑适配器测试

一致性测试保证三端共有的语义，但不替代适配器自己的细节测试：

- React StrictMode 的重复挂载与闭包更新；
- Vue 指令的更新、销毁与 SSR 边界；
- 原生 JS 的显式解绑与 DOM 先存在时的派生让路；
- 各框架自己的类型定义与构建产物。

因此发布前仍应分别运行 `@plingjs/vue`、`@plingjs/react`、`@plingjs/vanilla` 的包测试。

## 当前边界

- 覆盖 jsdom 下的动作与问答契约，不替代真实浏览器里的滚动 / 动画 / 遮挡验证；
- 混合框架页面已由 `cases/060-mixed-framework-page` 与[混合框架页面指南](/guide/mixed-framework)覆盖；open Shadow DOM 与同源 iframe 已由[页面投影](/guide/projection)覆盖；跨域 iframe 与跨页面远程会话仍未覆盖；
- 三端共享 core / dom / agent，但 `@plingjs/react` 不依赖 `@plingjs/vue`，反之亦然。

共有语义继续加进 `059`；混合页面与跨容器边界继续加进 `060` 或后续案例，不再复制新的测试包。
