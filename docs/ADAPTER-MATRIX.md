# 适配器能力矩阵

> 状态：工作文档，随实现与案例更新。
> 用途：在写 Reference、Recipe 和教程前，先确定“某个能力在某个适配器里到底是什么状态”。文档不得超出本表。
> 判定原则：只有存在真实 API、真实案例或测试的能力，才写 `Supported`；只实现了子集写 `Partial`；不存在写 `Missing`。

## 1. 状态定义

| 状态 | 含义 |
| --- | --- |
| `Supported` | 有公开 API、至少一个可运行案例，且边界与错误行为可验证 |
| `Partial` | 有可用实现，但缺参数、UI、生命周期或部分场景；文档必须写明缺什么 |
| `Missing` | 当前没有公开 API；不得用“即将支持”代替 |
| `Not applicable` | 该能力不属于适配器职责，例如 Surface 协议本身 |
| `Blocked` | 已有设计，但受外部条件或未完成依赖阻塞；不得进入公开主路径 |

## 2. 四端总表

| 能力 | Vue 3 (`@plingjs/vue`) | React (`@plingjs/react`) | Vanilla / jQuery (`@plingjs/vanilla`) | Vue 2.7 (`@plingjs/vue2`) |
| --- | --- | --- | --- | --- |
| 元素动作 | `Supported`：`v-tool` / `createPling` | `Supported`：`usePlingTool` | `Supported`：`pling.tool()` | `Supported`：`v-tool` |
| 函数级动作 | `Supported`：`useAgentTool` | `Supported`：`useAgentTool` | `Supported`：`pling.action()` | `Supported`：`pling.action()` |
| 记录 | `Supported`：`v-record` | `Supported`：`usePlingRecord` | `Supported`：`pling.record()` | `Supported`：`v-record` |
| 区域与可见性 | `Supported`：`v-scope` | `Supported`：`usePlingScope` | `Supported`：`pling.scope()` | `Supported`：`v-scope` |
| 只读状态 | `Supported`：`useAgentState` | `Supported`：`usePlingState` / `exposePlingState` | `Supported`：`pling.state()` | `Supported`：`useAgentState` |
| store 字段白名单 | `Supported`：`useAgentStoreState` | `Missing` | `Missing` | `Supported`：`useAgentStoreState` |
| 确认闸门 | `Supported`：`confirm` / agent gate | `Supported`：`confirm` / agent gate | `Supported`：`confirm` / agent gate | `Supported`：`confirm` / agent gate |
| 人工接力 | `Supported`：`handoff` | `Supported`：`handoff` | `Supported`：`handoff` | `Supported`：`handoff`（指令透传） |
| 复合动作 `steps` | `Supported` | `Supported`：`usePlingTool({ steps })` | `Supported`：`pling.tool({ steps })` | `Missing` |
| 页面反馈 `v-feedback` | `Supported` | `Supported`：`usePlingFeedback` / ARIA 自动收集 | `Supported`：`pling.declareFeedback()` / ARIA 自动收集 | `Missing` |
| 分步指引 / 目标高亮 | `Supported`：`pling_locate` / `handoff.steps` / `v-guide-target` | `Supported`：`pling_locate` / `handoff.steps` / `usePlingGuideTarget` | `Supported`：`pling_locate` / `handoff.steps` / `pling.guideTarget()` | `Supported`：`pling_locate` / `handoff.steps` / `v-guide-target` |
| 任务入口 `v-task` / `pling.ask` | `Supported` | `Supported`：`pling.ask` / `AgentDock` 的 `quick` | `Supported`：`pling.declareTask()` / `pling.ask()` / Dock 的 `quick` | `Missing` |
| 助手界面 | `Supported`：Dock / Inline / Sidebar / Chat / Panel | `Supported`：Dock / Inline / Sidebar / Chat | `Supported`：Dock | `Supported`：共享 Dock |
| 窗口内模型设置 | `Supported`：`modelSettings: off / readonly / byok` | `Missing` | `Supported`：Dock 的 `modelSettings` | `Missing` |
| 调试检查器 | `Supported`：`debug` | `Supported`：`debug` | `Supported`：Dock 的 `debug` | `Missing` |
| 覆盖率扫描 | `Supported`：`inspectCoverage()` | `Supported`：`pling.inspectCoverage()` | `Supported`：`pling.inspectCoverage()` | `Supported`：`pling.inspectCoverage()`（继承 Vanilla） |
| L1 自动派生 | `Supported`：`derive` | `Supported`：`derive` | `Supported`：`derive` | `Supported`：`derive`（继承 Vanilla 选项） |
| 混合框架共享页面 | `Supported`：`shared` / `namespace` | `Supported`：`shared` / `namespace` | `Supported`：`shared` / `namespace` | `Supported`：`shared` / `namespace` |
| 页面身份与路由 | `Supported`：`page` / Router 适配 | `Partial`：`registry.setPage` 手写同步；React Router 案例已验证 | `Supported`：`page` + history 监听；可接 Router-like `afterEach` | `Missing` |
| 主题与语言 | `Supported`：`ui.locale` / `ui.theme` | `Supported`：`ui` | `Supported`：`ui` | `Supported`：`ui` |
| 敏感值声明 | `Supported`：`sensitive()` 重导出 | `Partial`：需从 `@plingjs/core` 引入 | `Supported`：`sensitive()` 重导出 | `Partial`：需从 `@plingjs/core` 引入 |
| Surface describe / invoke | `Not applicable`：属于 `@plingjs/surface` | `Not applicable` | `Not applicable` | `Not applicable` |
| 路由 / MPA 连续性 | `Partial`：Vue Router 与案例已验证 | `Partial`：依赖宿主路由 | `Partial`：依赖页面桥接 | `Partial`：未验证 Router 集成 |
| SSR / Nuxt / Next.js | `Partial`：Vite SSR 生命周期已有案例；Nuxt 只记录客户端插件放置方式，未构建完整 Nuxt 工程 | `Partial`：Vite SSR 与 Next.js App Router 边界已有案例；未构建完整 Next.js 工程 | `Not applicable` | `Not applicable` |

## 3. Vue 2.7 的准确边界

`@plingjs/vue2` 是真实适配器，不是占位页。它通过 `@plingjs/vanilla` 复用同一套 DOM 执行层，因此动作、记录、区域、状态、确认、人工接力和共享 Dock 的行为与另外三端一致。差异集中在三处：

1. 只支持 Vue 2.7；2.6 及更早版本没有本包使用的 Composition API，不在本适配器支持范围。无法升级的项目可改用 `@plingjs/vanilla` 手动声明，但没有指令与自动清理。
2. 没有实现 Vue 3 独有的声明式 UI 能力：`v-feedback`、`v-task`、模型设置面板与调试检查器。Vue 2.7 支持 `v-guide-target` 和 `inspectCoverage()`，但不提供 Vue 3 的 API 形态与诊断面板。
3. 没有 Vue 3 的组件入口；问答界面由 `pling.dock()` 提供，样式与行为复用共享 DOM dock。

对应的可运行证据是 `cases/078-vue2-todo-basic`。适配器测试覆盖插件安装、指令注册、状态读取与清理；案例测试覆盖动作、记录、区域、只读状态与 dock 接线。

## 4. React 的准确边界

React 适配器覆盖元素动作、函数级动作、记录、区域、只读状态、确认、人工接力、复合动作、页面反馈、指引目标、任务入口、调试检查器和覆盖率扫描。页面身份需要应用在路由变化时调用 `registry.setPage()`；仓库已有 React Router 7 案例，但没有与某个路由器绑定的自动适配器。

尚未提供的是 store 专用适配器与窗口内模型设置：状态应在组件或入口用 `usePlingState` / `exposePlingState` 选字段，密钥与模型入口仍由应用自己管理。完整 Next.js 工程也尚未作为独立案例验证，现有案例验证的是 Vite SSR 和 App Router 所需的边界。

需要新增能力时，不要通过“移植 Vue 组件”解决；应按 `packages/` 的边界新增 React 实现，或把能力下沉到 `core` / `agent`。

## 5. Vanilla / jQuery 的准确边界

Vanilla 适配器与 Vue 3 共用 core / dom / agent，动作、记录、区域、只读状态、复合动作、确认、人工接力、页面反馈、任务入口、指引目标、派生、页面身份、覆盖率扫描、调试器与模型设置都已接通。差别只在接口形态：它没有 Vue 指令和组件，改用显式 DOM 方法。

- 元素能力：`pling.tool()`、`pling.record()`、`pling.scope()`、`pling.state()`、`pling.declareFeedback()`、`pling.declareTask()`、`pling.guideTarget()`。
- 助手界面：`pling.dock()` 支持 `dock` / `sidebar` / `inline` 三种布局；`debug` 打开只读请求检查器，`modelSettings` 打开 `readonly` / `byok` 配置。共享 continuity 启用时，Dock 还提供“任务”页，可只读跟随、接管或分叉其他标签页 / 设备上的任务。
- 诊断与外部能力：`pling.inspectCoverage()`、`pling.page`、`pling.surfaceGateway()` 与 `createSurfaceAccessPanel()`。
- 生命周期：没有框架的重渲染钩子。同一元素或同一状态 key 再次声明会替换旧声明；元素销毁时仍应调用返回的解绑函数。节点已被移除却未解绑的登记，由 `pling.destroy()` 最终清理。

它没有组件树，也没有 store 概念，因此 `AgentDock` / `AgentInline` 这类组件和 `useAgentStoreState` 不适用；对应能力分别由 Dock 控制器和显式字段选择完成。SSR 不属于 DOM 适配器职责。

jQuery 项目按同一路径接入：在 DOM 就绪后对元素调用这些方法，不需要额外适配层。Vue 2.6 及更早版本也可这样使用：保留 Options API 与原有事件处理，在组件挂载后声明元素，并在列表更新或组件销毁时显式解绑。

## 6. 文档写作约束

- Reference 的“兼容性”一栏必须直接引用本表，不得凭印象补全。
- Recipe 的四端代码块只能展示本表标为 `Supported` 或 `Partial` 的写法；`Partial` 要在正文说明缺什么。
- 教程主路径仍以 Vue 3 为准；其他三端各自成线，不把 Vue 3 独有能力混入“通用用法”。
- 新增适配器能力时，先改实现与案例，再改本表，最后改 Reference / Recipe。顺序反过来会产生无法执行的示例。
