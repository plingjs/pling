# 只读调试检查器

## 1. 介绍

对应能力：`<AgentDock debug>`、`<AgentInline :debug>`、`AgentRuntime.trace`。

这个案例解决一个具体问题：模型做错时，开发者只能看到聊天结果和动作流水，却看不到**模型那一轮究竟收到了什么**。调试检查器把真实请求、工具清单、页面投影和响应放在同一个聊天窗口里，不创建第二个 runtime，也不允许从调试界面执行动作。

## 2. 快速上手

```bash
pnpm --filter @plingjs/case-075-vue-debug-inspector dev
```

打开页面后：

1. 点击右下角聊天入口。
2. 让助手完成一个待办操作，例如 `Mark Water the plants as done`。
3. 切到 **Activity**。
4. 在“执行记录”标题旁点击“诊断信息”。

检查器会展开运行状态、页面投影和模型调用。最近一次调用默认展开。

## 3. 最小接入

调试检查器默认关闭。只改一个属性：

```vue
<AgentDock debug />
```

只想保留最近 8 次调用：

```vue
<AgentDock :debug="{ maxCalls: 8 }" />
```

直接使用布局无关的 `<AgentInline>` 时：

```vue
<AgentInline debug />
```

如果希望整个应用统一开启，可以在应用级配置 trace：

```ts
createPling({
  agent: { trace: true },
});
```

这时没有显式写 `debug` 的问答入口会同时获得检查器入口；`:debug="false"` 可以单独关掉某个入口。通常不需要这一层，业务项目用 `<AgentDock debug>` 就够了。

## 4. 检查器里有什么

### 4.1 运行状态

- 当前模型与模型配置是否就绪。
- 当前上下文 token、轮数上限。
- 已保留的模型调用数量。

### 4.2 页面投影

这是模型实际拿到的页面视图，不是另做一份 DOM 分析：

- 当前页面身份。
- 可用动作、动作类型、区域路径和说明。
- 当前不可用的动作及原因。
- 区域、记录、状态和页面反馈。
- 交互元素声明覆盖率。

### 4.3 真实模型请求

每次调用展示：

- 第几轮、状态、耗时、上下文 token。
- 实际发送的 system / user / assistant / tool 消息。
- 实际发送的 function tools。
- 模型的文本回复与 tool calls。
- 该次调用发生时的页面快照摘要。

消息记录在循环真正调用模型的位置生成，因此不会出现“从聊天事件反推、结果对不上”的情况。

### 4.4 敏感数据

检查器按**实际出站内容**展示。页面声明过的敏感值仍然是 `{{p:…}}` 代号，不会调用 `revealSensitive` 还原真值。

如果业务需要连开发调试也不能看到某些内容，应在页面声明层使用敏感值能力，而不是依赖调试开关。

## 5. 行为与边界

### 5.1 同一个 runtime

检查器直接读取当前聊天正在使用的 runtime 和 registry：

- 不另建 loop；
- 不另建确认队列；
- 不复制 registry；
- 不提供执行按钮。

因此它显示的就是用户刚才那次会话，而不是一份“看起来差不多”的旁路状态。

### 5.2 请求时快照

页面会继续变化，所以每次模型调用都保留当时的动作清单摘要。当前页面投影与“本次调用时的页面”是两个不同视角，不能混用。

### 5.3 有界内存

默认只保留最近 20 次模型调用，超出后丢弃最旧记录。`maxCalls` 可调，但不能无限增长。

清空对话会同时清空模型调用记录。

### 5.4 只记录主循环的模型调用

历史压缩使用模型生成摘要，但它不是一次面向用户的页面调用，因此不会进入检查器的 `calls` 列表。下一轮真实请求会体现压缩后的历史摘要。

## 6. API 参考

### `<AgentDock>`

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `debug` | `boolean \| { maxCalls?: number }` | `false` | 在 Activity 中显示只读调试入口 |

### `<AgentInline>`

与 `<AgentDock>` 相同。适合企业工作台把会话直接放进页面网格的场景。

### `AgentRuntime.trace`

开启后为 `AgentTraceRecorder`，否则为 `null`。

| 成员 | 说明 |
| --- | --- |
| `calls` | 有界的 `AgentTraceCall[]`，旧记录在前 |
| `record(input)` | 由循环写入一次完成的请求 |
| `clear()` | 清空记录 |
| `subscribe(listener)` | 订阅新增或清空 |

`AgentTraceCall` 包含 `turn`、`status`、`durationMs`、`messages`、`tools`、`snapshot`、`response`、`error` 和 `contextTokens`。

## 7. 验证

```bash
pnpm --filter @plingjs/case-075-vue-debug-inspector test
pnpm --filter @plingjs/case-075-vue-debug-inspector typecheck
```

手动验证：

1. 发一句普通聊天，确认 Activity 出现调用记录。
2. 让助手操作一个待办，确认工具清单和动作参数变化。
3. 点击清空，确认对话与调用记录同时消失。
4. 切换中文，确认调试界面文案跟随 framework locale。

## 8. 已知限制

- trace 只存在内存中，刷新页面即丢失。
- 调试视图默认关闭，但一旦开启，能打开聊天窗口的人就能看到 system prompt、动作清单和请求消息。生产环境应按角色或环境变量决定是否启用。
- 当前只提供 Vue 入口；agent 层 trace 可被 React / Vanilla 适配器复用，但这两个适配器还没有对应的检查器界面。
