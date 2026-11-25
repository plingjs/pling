# Pling 教程能力覆盖矩阵

> 状态：**Aligned — 已与大纲 v1.15 对齐**（2026-11-24）
> 角色：回答两个问题：框架已有的能力分别在哪里教；哪些能力不进入教程主线，但必须进入 Reference、Recipe 或案例。
> 上游：`content/TUTORIAL-OUTLINE.md` 负责章节 ID、标题、路由、顺序与可见性；本文件负责能力覆盖与内容承载方式。

## 1. 判断规则

教程、Reference、Recipe 和案例承担不同职责：

| 类型 | 读者问题 | 完整度目标 | 写法 |
| --- | --- | --- | --- |
| Tutorial | 「我第一次接入，下一步做什么？」 | 路径完整 | 一条连续路径，每章只增加一组概念 |
| Reference | 「这个参数是什么？默认值是多少？」 | 能力完整 | 穷举 API、配置、错误码与边界 |
| Recipe | 「我有一个具体任务，怎么做？」 | 任务完整 | 从问题出发，允许跳读，可组合多项能力 |
| Case / Evidence | 「它真的能工作吗？失败在哪里？」 | 证据完整 | 可运行代码、测试、限制与实测结果 |
| Concept | 「这套东西为什么这样设计？」 | 心智模型完整 | 稳定概念，不依赖某个框架的写法 |

一项能力进入 V3 主线，必须满足至少一条：

1. 不介绍它，下一章就无法继续（例如模型配置）；
2. 它决定页面能力是否可靠（例如 `scope` 裁剪、视口外动作）；
3. 它在多数真实页面中都会遇到（例如记录、状态、路由身份）；
4. 它改变安全或信任边界（例如确认、人工接力、敏感值）。

不满足以上条件的进阶能力，进入 Reference 或 Recipe，不单独占用主线章节。

## 2. Vue 3 主线

V3 使用一个冻结的 Todo 业务应用作为主案例。业务状态、业务函数和页面结构尽量保持不变；章节只改变接入层。需要不同页面形态时，才切换业务 Demo。

| ID | 章节 | 业务 Demo | 本章新增概念 | 必须覆盖 |
| --- | --- | --- | --- | --- |
| V3-02 | Installation and model configuration | 空 Vue 3 应用 | 安装、样式、插件、模型配置、就绪诊断 | `.env.local`、显式 config、相对路径、缺少配置时的错误 |
| V3-03 | Quick start: a complete Todo agent | 完整 Todo，第一条可用路径 | `{ id, desc, kind }`、`v-scope`、`v-record`、`AgentDock` | 新增待办 + 标记完成；未声明控件不可见；手动与 Agent 走同一业务函数 |
| V3-04 | Inspect one agent run | 同一 Todo，打开 `debug` | 只读运行检查器、`maxCalls` | 系统提示词、页面投影、工具、真实 messages、请求时快照；调试不是隐私边界 |
| V3-05 | Actions with input and verified results | 同一 Todo | `params`、`run`、`available`、`expect` | 一个业务操作对应一个 tool；参数校验；成功判据；`waitFor` 与页面落定 |
| V3-06 | Real controls and custom components | 同一 Todo | `select`、`press`、`hover`、`target`、`autoTarget`、`fidelity` | 原生控件与自定义组件的差别；何时必须走 `run`；模拟不准时如何退化 |
| V3-07 | Records, row actions, and change evidence | 同一 Todo + 订单列表 | `v-record`、动作折叠、`changed` | 行数据与 `record` 参数；同类动作折叠；执行前后证据 |
| V3-08 | Function-level tools | 同一 Todo | `useAgentTool` | 没有 DOM 元素、但有业务实现的动作；何时不该伪造一次点击 |
| V3-09 | Regions, visibility, and overlays | Todo 增加编辑弹窗 | `v-scope`、区域语义、活跃区域、裁剪、遮挡 | 区域不是权限；弹窗打开时底层动作不可用；探索动作的生成条件 |
| V3-10 | Long lists, scrolling, and offscreen actions | 同一 Todo + 长列表压力场景 | `reveal`、自动滚动、`pling_scroll_*` | 视口外记录；滚动后复查；虚拟列表的限制 |
| V3-11 | State exposure | 同一 Todo | `useAgentState`、`useAgentStoreState` | 只暴露视图，不倾倒 store；Pinia / Vuex 字段白名单 |
| V3-12 | Page identity and routing | Router 订单 Demo | 页面身份、路由、MPA 检查点 | 模型如何确认「我在哪」；query 白名单；导航后的最小续跑 |
| V3-13 | Assistant surfaces, layout, and task entry points | 同一 Todo | Dock / Sidebar / Inline / Chat / `v-task` | 入口位置与任务路由；`AgentPanel` 只用于开发 |
| V3-14 | Page feedback, target highlighting, and human guidance | 同一 Todo | `v-feedback`、presence、`v-guide-target` | 目标高亮；分步指引；页面反馈如何进入模型上下文 |
| V3-15 | Confirmation and human handoff | 同一 Todo | `confirm`、`handoff` | 确认与接力的区别；审批发生在哪一端；拒绝与超时 |
| V3-16 | Flows, async work, and recovery | 工单 / 订单 Demo | `steps`、异步等待、失败续跑 | 对模型是一个 tool；步骤仍走同一执行管线；恢复条件 |
| V3-17 | Runtime limits, observability, and error codes | 同一 Todo | `maxTurns`、预算、telemetry、错误码 | 限额何时触发；一次运行如何观测；错误如何定位 |
| V3-18 | Sensitive data | 订单 Demo | `sensitive()` 三种模式 | 模型知道字段存在但看不到真值；执行前还原；出站脱敏 |
| V3-19 | Model gateway and authentication | 同一 Todo | 薄 Node 网关、JWT / cookie、密钥边界 | 浏览器不保存生产密钥；同源请求；限流、审计与错误语义 |
| V3-20 | Testing, coverage, and evaluation | 同一 Todo | 脚本模型、覆盖率、评测、诊断面板 | `createReplayLlm`、`runEvaluation`、`inspectCoverage()`、确定性测试 |
| V3-21 | Production release | 同一 Todo | 限额、重试、观测、发布 | 上下文预算、telemetry、错误率、升级检查 |
| V3-22 | Migrating an existing Vue app | 存量 Vue 应用 | 最小迁移路径 | 不改业务函数；先声明一个动作；逐步扩大暴露面 |
| V3-23 | Exposing selected capabilities to external agents | 订单 Surface Demo | Surface、身份、委托、审批 | 只开放选定能力；外部 Agent 不获得通用 DOM 逃生口 |
| V3-24 | Nuxt and SSR | Nuxt 示例 | 挂载时机、客户端边界 | SSR / hydration 下何时创建运行时；哪些能力只能在浏览器执行 |

## 3. 能力覆盖

### 3.1 安装、模型与会话

| 能力 | 主线承载 | 其他承载 | 状态 / 边界 |
| --- | --- | --- | --- |
| `createPling` / `pling.plugin` / 样式入口 | V3-02、V3-03 | REF Vue adapter | 主线 |
| `.env.local` 与环境变量 | V3-02 | REF configuration、TS-05 | 主线；V3-03 只复习一次 |
| 显式 `agent.config` 覆盖 | V3-02 | REF configuration | 主线 |
| 缺少 baseUrl / model / key 的就绪诊断 | V3-02 | TS-05 | 主线 |
| `maxTurns`、`contextTokens`、`maxTokens`、`reserveForOutput`、`compactRatio`、`keepRecent` | V3-02 先说明，V3-17 深入 | REF agent runtime | 主线只讲默认值与调参时机 |
| 流式、取消、重试 | V3-16 | REF agent runtime | 进阶；不打断首次成功路径 |
| `turnsUsed`、telemetry、token / 耗时 / 成本 | V3-17 | REF diagnostics、AgentPanel | 进阶 |
| 只读运行检查器 / `debug` / `maxCalls` | V3-04 | REF diagnostics、OPS-05 | 开发期工具；生产默认关闭 |
| 错误码与失败模型 | V3-05 引入，V3-17 系统化 | REF error codes、TS 线 | 主线引入，Reference 穷举 |

### 3.2 动作与执行

| 能力 | 主线承载 | 其他承载 | 状态 / 边界 |
| --- | --- | --- | --- |
| 字符串 `v-tool` | — | REF Vue adapter | 只用于最短试验；主线从稳定 id 开始 |
| 对象 `{ id, desc, kind }` | V3-03 | REF Vue adapter | 稳定 id 与风险分级 |
| `click` / `type` / `select` / `press` / `hover` | V3-03、V3-05、V3-06 | REF actions、RCP forms | 真实控件与自定义组件在 V3-06 展开 |
| `target` / `autoTarget` / `fidelity` | V3-06 | REF target resolution | 自定义组件与模拟不准时的兜底 |
| `params` / 参数约束 / 动态选项 | V3-05 | REF params、RCP forms | 主线 |
| `available` | V3-05 | REF actions | 可用性不是权限 |
| `expect` / `waitFor` / `settle` | V3-05 | REF timing、RCP async | 主线 |
| `minActionIntervalMs` | V3-14 或 V3-16 的演示节奏 | REF runtime | 只在需要让人看清动作时使用 |
| `useAgentTool` | V3-08 | REF function tools、RCP | 没有 DOM 元素的动作；不伪造点击 |
| `steps` / 流程续跑 | V3-16 | REF flows | 主线 |
| `confirm` / `handoff` | V3-15 | REF approval / handoff | 主线 |
| `TaskDefinition.objective/constraints/successCriteria` / `TaskField.recommended/agentWritable` / `TaskController` / `TaskBinding` | C-15、V3-25、R-25、J-15、V2-09 | REF-15、五个 `course-workspace*` demo | 任务层以目标和工作记忆引导现有 action；不新增执行器、权限或审批 |
| `AgentSetup.profileStorageKey` / `AgentRuntimeOptions.personalization` / localStorage preferences | V3-26、R-26、J-16、V2-10 | 四个 `assistant-memory-skills-*` demo | 用户手动维护本机记忆与纯文本 Skill；只作为每轮模型上下文，不新增页面动作或权限 |
| `requiresRecord` / 行级绑定 | V3-25、R-25、J-15、V2-09 | REF-15 | 选中的记录由页面提供，不进入用户表单；绑定不是授权 |
| `field.lookup` / `searchAction` / `registerTaskLookupActions` | C-15、V3-25 | REF-15 | 界面与助手共用同一搜索；只读窄动作，不开放整表查询 |
| `PreToolUse` / `PostToolUse` hooks | — | REF-02、案例 038 | 进阶；企业策略层 |
| `derive: true` / L1 自动派生 | — | REF derivation、case 020 | 可选模式；不得写成「未注册也兜底」 |

### 3.3 页面理解

| 能力 | 主线承载 | 其他承载 | 状态 / 边界 |
| --- | --- | --- | --- |
| `v-record` / 行字段 | V3-03、V3-07 | REF records、case 017 | V3-03 先用最短形式；V3-07 深入字段、折叠与证据 |
| 同类行内动作折叠 | V3-03、V3-07 | REF records、case 018 | 主线；解决动作爆炸 |
| 成功回执的 `changed` | V3-07 | REF evidence、case 019 | 主线 |
| 视口外记录 / `reveal` | V3-10 | REF offscreen、case 034 | 主线；虚拟列表仍需业务动作 |
| `pling_scroll_*` / 探索动作 | V3-10 | REF scope、case 022 | 主线 |
| `v-scope` / 区域语义 | V3-03 最小用法、V3-09 完整 | REF scope、case 026 | 主线 |
| 活跃区域 / 裁剪 / 遮挡 | V3-09 | REF scope、case 015 / 047 | 主线 |
| `v-feedback` / ARIA 自动收集 | V3-14 | REF feedback、case 028 | 主线 |
| `useAgentState` | V3-11 | REF state、case 010 | 主线 |
| `useAgentStoreState`（Pinia / Vuex） | V3-11 | REF state、case 039 | 主线 |
| 页面身份 / router / query 白名单 | V3-12 | REF page identity、case 029 / 030 | 主线 |
| MPA / 跨标签页 / 跨上下文续跑 | V3-12 最小闭环 | REF continuity、case 062 / 067 / 068 / 069 | 进阶部分转 Reference |
| Shadow DOM / iframe 投影 | — | REF-12、C-14、cases 065 / 066 | 进阶 |
| 混合框架 / namespace | — | REF-12、cases 059–064 | 进阶 |

### 3.4 人类交互

| 能力 | 主线承载 | 其他承载 | 状态 / 边界 |
| --- | --- | --- | --- |
| `AgentDock` | V3-03、V3-13 | REF chat UI、case 014 / 073 | 主线 |
| `AgentInline` / Sidebar / 内嵌入口 | V3-13 | REF chat UI、case 072 / 073 | 主线只讲选择原则 |
| `AgentChat` / 自定义 UI | V3-13 | REF chat UI | 进阶 |
| `v-task` / `pling.ask()` | V3-13 | REF chat UI、case 072 | 人使用的任务入口，不注册动作 |
| 目标高亮 `presence` | V3-14 | REF presence、case 035 | 默认开启；自定义效果转 Reference |
| `v-guide-target` / handoff 分步指引 | V3-14 | REF handoff、case 040 | 主线 |
| 主题、locale、按钮文案 | OPS-02 | REF UI、V3-13 | 共享内容，不占主线章节 |

### 3.5 安全、生产与协议

| 能力 | 主线承载 | 其他承载 | 状态 / 边界 |
| --- | --- | --- | --- |
| `sensitive()` / 出站脱敏 | V3-18 | C-06、REF sensitive、case 036 | 主线 |
| 模型网关 / 鉴权 / 限流 / 审计 | V3-19 | OPS-03、REF gateway | 主线只做接入，部署细节转 OPS |
| 测试 / 评测 / 覆盖率 | V3-20 | OPS-05、REF diagnostics | 主线 |
| 生产检查 | V3-21 | OPS-04 | 主线 |
| 存量应用迁移 | V3-22 | RCP migration、case 011 / 048 | 主线 |
| Surface / 外部 Agent | V3-23 | S 线、REF surface | 主线只做最小接入 |
| Surface `tasks` 描述 | — | REF surface、REF-15 | 只说明业务流程，不授予 capability；执行仍走 `invoke`、作用域、审批与审计 |
| 一次性审批 / 委托凭证 | — | S-04 / S-09、cases 043–055 | 协议与企业能力，不在 Vue 主线 |
| SSR / Nuxt | V3-24 | REF Vue adapter、TS-10 | 主线只讲边界 |

### 3.6 Vue 2.7 Legacy

| 能力 | 章节 | 可运行验证 | 状态 / 边界 |
| --- | --- | --- | --- |
| 支持范围与安装 | V2-01、V2-02 | `v2-02-install-mount` | 仅 Vue 2.7；不包含 Vue 2.6 |
| 指令声明与共享 dock | V2-03、V2-04、V2-06 | `v2-03-quickstart`、`v2-04-directive-actions`、`v2-06-assistant-dock` | 复用 `@plingjs/vanilla` 的 DOM 执行与问答入口 |
| 记录、弹窗与可见性 | V2-05 | `v2-05-records-and-dialogs` | 记录由当前渲染对象提供；弹窗动作随 DOM 生命周期注销 |
| Guided Tasks 与记录绑定 | V2-09 | `course-workspace-vue2` | 复用 `@plingjs/vanilla` 的共享任务卡；行级备注任务通过 `open()` 取得当前课程 |
| 测试与部署 | V2-07 | `v2-07-test-and-deploy` | 使用 `createReplayLlm`、执行器与 production build 验证 |
| 迁移到 Vue 3 | V2-08 | `v2-05` + `v3-09` 对照 | 跨夹具迁移指南；不复制第三份业务页面，避免两端漂移 |

## 4. 明确不进入 V3 主线的内容

- L1 自动派生；主教程必须继续强调「未声明不兜底」。
- PreToolUse / PostToolUse 钩子；它属于企业策略与审计。
- Shadow DOM、同源 iframe、混合框架与 namespace。
- 跨设备连续性、完整委托凭证、Surface Gateway 部署。
- 拖拽排序、虚拟列表、上传、向导、批量操作；这些用 Recipe 配案例。

## 5. 当前产品缺口

| 缺口 | 影响 | 当前处理 |
| --- | --- | --- |
| 窗口内模型设置仅 Vue 3 支持 | Vue 3 可以在可信页面里使用 `modelSettings: readonly / byok`；React、原生 JS 与 Vue 2.7 没有内建设置面板 | 其他适配器通过应用自己的设置页或服务端代理配置模型；BYOK 的边界、持久化与安全要求见 RCP-13 |
| 没有通用第三方插件注册体系 | 目前只有 Vue 插件安装、hooks 与 namespace | 文档不得把 Vue 插件描述成插件生态 |
| 虚拟列表没有通用自动定位 | 未渲染的行没有 DOM，框架无法 reveal | 业务提供 `scroll_to_*` 一类动作；作为 Recipe 讲 |

## 6. 维护规则

1. 新增公开 API 或配置项时，同一次改动必须在本矩阵找到承载位置。
2. 只有满足第 1 节四条标准之一，才能新增 V3 主线章节；否则进入 Reference 或 Recipe。
3. 每个 V3 章节至少绑定一个可运行夹具或案例；没有验证路径的能力不得标为完成。
4. Reference 必须穷举参数、默认值、错误码与失败语义；教程只讲最常用路径。
5. 任何安全能力都要同时写明「能防什么」和「不能防什么」。
