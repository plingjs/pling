# 跨适配器一致性：同一份业务，三种前端

## 1. 介绍

Pling 的适配器有三个：`@plingjs/vue`、`@plingjs/react`、`@plingjs/vanilla`。
它们不应该各自维护一套“动作怎么投影、错误怎么返回、对话怎么流式输出”的规则。
否则同一个业务能力在 Vue 页面能用、换到 React 就悄悄变了语义，开发者和 agent 都要重新学习。

这个案例把同一份 Todo 业务分别挂到三种前端上，并回答一个问题：

> **换框架可以换写法，但 agent 看到的世界和得到的回执必须一样。**

它刻意不新建 `@plingjs/testing` 包。一致性证据属于案例，框架仍然只在 `packages/` 里演进；
等远程会话、iframe、Shadow DOM 等边界也稳定后，再决定是否提炼公共测试套件。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-059-cross-adapter-contract test
pnpm --filter @plingjs/case-059-cross-adapter-contract typecheck
```

预期：2 个测试文件、6 项测试通过。这个案例没有 demo 页面，也没有真模型调用；
它跑在 jsdom 里，用确定性受控 LLM 代替网络。

先看两个入口：

- `test/parity.test.ts`：快照、执行、确认与销毁；
- `test/streaming.test.ts`：三个真实问答入口的流式与取消。

## 3. 同一份业务，三种声明方式

`test/model.ts` 提供同一份数据：

```ts
[
  { id: "t1", text: "买牛奶", done: false },
  { id: "t2", text: "买牛奶", done: true },
  { id: "t3", text: "写周报", done: false },
]
```

前两条文案相同、id 不同，专门用来验证“按内容猜行”一定会出错，记录 id 才是身份。

`test/harness.tsx` 里三端只保留各自的接入习惯：

| 端 | 动作 | 记录 | 生命周期 |
| --- | --- | --- | --- |
| React | `usePlingTool` ref | `usePlingRecord` ref | 卸载自动注销 |
| Vue | `v-tool` | `v-record` | 组件卸载自动注销 |
| Vanilla | `pling.tool(element, options)` | `pling.record(element, value)` | 显式调用返回的解绑函数 |

被验证的业务行为完全相同：新增、切换完成、删除、清除已完成、一个永远不可用的“同步”按钮，
以及 `add_todo` / `draft` 两个全局动作。按钮的点击处理仍然是业务自己的函数；
Pling 只声明“这个元素能做什么”，执行时调用真实元素。

## 4. 一致性契约覆盖了什么

### 4.1 动作投影

`projectSnapshot()` 先按 id 排序，再逐字段比较：

```ts
{
  id, primitive, description, kind, approval,
  params, fidelity, source, scope, scopePath,
  handoff, flowSteps, offscreen
}
```

测试要求三端得到同一组动作：

```text
add_todo
clear_completed
complete@t1
complete@t2
complete@t3
draft
remove@t1
remove@t2
remove@t3
```

其中行内动作由共享的自动派生器生成，`source: "derived"`；危险动作为
`kind: "danger"`、`approval: "ask-always"`。如果某个适配器漏传 `scope`、把 id 铸成
`remove@0`，或者少了一档保真度，这组断言会直接失败。

### 4.2 记录与动态列表

同一个列表在三端都必须投影成：

```ts
records.map((record) => record.id) // ["t1", "t2", "t3"]
records[0].fields                 // { text: "买牛奶", done: false }
recordIds                         // ["t1", "t2", "t3"]
```

动态操作按同一顺序执行：

1. `add_todo` 新增“遛狗”，得到 `t4`，并出现 `complete@t4` / `remove@t4`；
2. 删除 `t2`，`t1` 必须还在 —— 同名文案不能误伤；
3. `complete@t3` 后，模型看到的字段必须是 `done: true`。

三端最后再比一次完整快照。动态列表最容易暴露“React 闭包旧了”“Vue 没等到下一帧”
“Vanilla 忘了重扫派生器”这类适配器差异。

### 4.3 错误与确认

每个适配器都用同一个 `createExecutor()` 与同一个 `createPolicy()` 执行：

| 场景 | 期望错误码 |
| --- | --- |
| 执行不存在的动作 | `ACTION_NOT_FOUND` |
| 执行 disabled 且声明 `available` 的动作 | `ACTION_UNAVAILABLE` |
| `add_todo` 缺少 `text` | `INVALID_PARAMS` |
| 拒绝危险动作的确认 | `PERMISSION_DENIED` |

危险动作被拒绝时，三端交给确认策略的请求也必须一致：

```ts
{ id: "remove@t1", kind: "danger", approval: "ask-always", description: "点击「删除」" }
```

并且拒绝后业务数据不变；只有确认通过后 `t1` 才消失。

### 4.4 卸载清理

`destroy()` / 组件卸载之后：

- `actions` 为空；
- `recordsTotal` 为 0；
- 页面上的 `[data-pling-record]` 与 `[data-pling-derived]` 都不存在。

这一项防止适配器把观察器、派生标记或 DOM 属性泄漏给下一个页面。

## 5. 流式对话契约

`test/chat-harness.tsx` 挂的是三端**真实问答入口**：

- React：`<AgentDock>`
- Vue：`<AgentDock>`
- Vanilla：`pling.dock()`

模型是一个受控 `Llm`：每次调用都返回一个 Promise，测试手动触发 `onDelta`、手动完成、
手动取消。它不发网络请求，所以断言是确定性的。

`test/streaming.test.ts` 钉住四条规则：

1. 多个 `assistant_delta` 只增长同一个助手气泡；
2. 最终 `final` 替换流式文本，不出现重复的一段；
3. 一次动作只产生一条 `tool_call` 与一条 `tool_result`；
4. 取消后保留已经生成的半句，停止“运行中”状态，但**不能伪装成 error**。

这套断言只关心对外可见的行为，不依赖 React / Vue / Vanilla 各自的面板 DOM 细节。

## 6. 怎么写自己的受控模型测试

核心是一个符合 `Llm` 类型的函数：

```ts
import type { Llm } from "@plingjs/core";

const calls: Array<{ resolve: (value: { content?: string }) => void }> = [];

const llm: Llm = (_messages, _tools, options) =>
  new Promise((resolve) => {
    calls.push({ resolve });
    options?.onDelta?.("已保存");
  });
```

测试里：

```ts
await send("保存当前待办");
calls[0]!.resolve({ content: "已保存" });
```

需要验证取消时，在 `options.signal` 上监听 `abort`，并以 `DOMException(..., "AbortError")`
拒绝 Promise。案例里的 `createControlledLlm()` 就是这层逻辑；它只是案例工具，不是发布 API。

## 7. 已知限制

- 只覆盖 jsdom 下的行为，不替代真实浏览器里的滚动、动画与遮挡测试；
- 只覆盖同一页面内的三个适配器，不覆盖 iframe、Shadow DOM、跨页面路由或远程会话；
- 流式测试验证的是问答入口的收口，不验证某个供应商的 SSE 解析；
- 没有引入截图或视觉回归；
- 三端 API 名字按各自习惯保留（`v-tool` / `usePlingTool` / `pling.tool`），一致性针对**契约**，
  不是强行统一语法。

## 8. 与其它案例的关系

- React 基础案例：显式声明与真模型 demo；
- React 自动派生案例：派生动作与 Vue 契约对照；
- Vanilla 基础案例：原生 JavaScript 的完整业务 demo；
- 本案例：把三端放进同一个执行器与同一组断言里，作为跨适配器回归基线。

后续扩展优先考虑：远程会话、iframe 与 Shadow DOM 的动作投影，以及混合框架页面里
作用域与记录 id 的冲突规则。
