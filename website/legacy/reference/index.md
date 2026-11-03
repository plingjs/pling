# 参考手册

这一区是**查**的：每个指令、组件、函数、配置项的完整参数。

::: info 写作中
参考手册按**已落地能力**逐页补：先写 S5 的人工接力，其余页面等公开面稳定后再落笔，
免得写两遍。用法与背景去[指南](/guide/)。
:::

## 计划中的页面

**指令**

- `v-tool` —— 全字段、类型、默认值、示例
- [`v-task` / `pling.ask()`](/reference/inline) —— 人使用的任务入口、共享会话路由与错误码（已落地）
- [`v-tool.handoff`](/reference/handoff) —— 人工接力的声明、事件与错误码（已落地）
- [`v-feedback`](/reference/feedback) —— 页面反馈的取值、快照结构、ARIA 自动收集与上限（已落地）
- [`kind` / `confirm`](/reference/approval) —— 审批档位、默认策略、动作形状与 fail-closed（已落地）
- [`Binding.reveal` / `Snapshot.recordIds`](/reference/offscreen) —— 视口外记录、不可见行内动作与自动滚动（已落地）
- [`page`](/reference/page-identity) —— 页面身份的来源、query 白名单、快照与提示词（已落地）
- [`@plingjs/server`](/reference/node-gateway) —— 薄 Node 网关的选项、鉴权、审计与错误码（已落地）
- [`@plingjs/surface`](/reference/surface) —— 外部 Agent 的能力发现与调用协议（实验，已落地协议内核）
- [`@plingjs/delegation`](/reference/delegation) —— 委托凭证生命周期、SSE handler、浏览器客户端与三个 port（可选集成包）
- [`@plingjs/continuity-http`](/reference/cross-tab-continuity#远程-http-集成包) —— 跨设备 HTTP authority、Web handler、`ContinuityBackend`、测试内存后端与后端一致性套件
- [`@plingjs/react`](/reference/react) —— React 适配器的 `createPling` / `PlingProvider` / `usePlingTool` / `useAgentTool` / `usePlingRecord` / `usePlingScope` / `AgentDock` / `AgentChat`
- [`@plingjs/vanilla`](/reference/vanilla) —— 原生 JS 适配器的 `createPling` / `tool` / `action` / `record` / `scope` / `state` / `dock` / `derive`
- [`createPlingPage()`](/guide/mixed-framework#createplingpage-与-shared) —— 混合框架页面的共享 registry / scopes 与 `shared` 生命周期
- [`页面投影（Shadow DOM / iframe）`](/reference/projection) —— 组合树查询、iframe 运行时共享、坐标投影与滚动
- [`跨上下文续接`](/reference/cross-tab-continuity) —— `scope: "browser" | "remote"`、租约、任务发现、`follow` / `takeover` / `fork` 与错误码
- [`PlingElement.inspectCoverage()`](/reference/coverage) —— 扫描交互声明覆盖情况与报告类型（已落地）
- [`runEvaluation()`](/reference/evaluation) —— 评测用例、报告、工具错误与业务结果断言（已落地）
- `v-record` —— 两种写法、字段挑选、边界
- `v-scope` —— 区域声明、自动生成的探索动作

**组合式 API**

- `createPling()` —— 选项全表、返回值
- [`@plingjs/ui`](/reference/ui) —— locale / message catalog / theme token / `pling.ui` 控制器
- [`useAgentState()` / `useAgentStoreState()`](/reference/store-state) —— 只读契约、有界序列化、Pinia / Vuex 取值规则

**组件**

- [`<AgentDock>` / `<AgentChat>` 聊天渲染](/reference/chat-ui) —— 消息类型、Markdown 行为与安全边界
- [`<AgentInline>` / `<AgentDock>` 布局](/reference/inline) —— 内联列、dock、sidebar、props / events / expose
- `<AgentDock>` / `<AgentChat>` / `<AgentPanel>` —— props / events / slots / expose

**`@plingjs/agent`**

- `createAgentRuntime()` / `resolveAgentConfig()` / `createOpenAiLlm()`
- `Llm` 接口（自定义模型实现）
- `SessionEvent` 事件类型
- `toActivityRows()` / `toTranscriptLines()`

**`@plingjs/core`**

- `createRegistry()` 与快照结构
- `createExecutor()` —— 7 步执行流水线
- UI 原语表
- `diffSnapshots()` / `describeDiff()`
- 错误码表

**横向**

- 配置全表（`.env.local` + `config` 字段 + 优先级）
- 动作 id 规约
