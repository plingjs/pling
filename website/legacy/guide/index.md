# 指南

这份指南讲**怎么用** —— 从 0 到跑通，再到上线。
想查某个 API 的具体参数，去[参考](/reference/)；想知道某个设计为什么这么做，去[深入](/design/)。

## 按你的情况选一条路

| 你的情况 | 从哪开始 |
| --- | --- |
| 第一次听说 Pling | [介绍](/guide/introduction) → [快速上手](/guide/quick-start) |
| 已经想动手了 | [快速上手](/guide/quick-start) |
| 要往存量 Vue 项目里接 | [存量项目迁移](/guide/migration) → [交互声明覆盖率](/guide/coverage) |
| 要往存量 React 项目里接 | [React 接入](/guide/react) —— 动作 / 函数工具 / 记录 / 区域 / 悬浮问答入口 |
| 要往原生 JS / 存量页面里接 | [原生 JS 接入](/guide/vanilla) —— 显式声明动作 / 记录 / 区域 / 只读状态 / 浮动问答入口 |
| 三端混用 / 关心行为是否一致 | [跨适配器一致性](/guide/consistency) —— 哪些契约必须一样、怎么回归 |
| 一个页面里同时有 Vue / React / 原生 JS | [混合框架页面](/guide/mixed-framework) —— 共享 registry，仍只放一个问答入口 |
| 页面里有 Shadow DOM 或同源 iframe | [页面投影](/guide/projection) —— 组合树 / 坐标投影 / 显式共享运行时 |
| 同一应用换标签页或设备，任务要接着做 | [跨上下文续接](/guide/cross-tab-continuity) —— 检查点 + 执行租约，只读跟随 / 手动接管 / 分叉 |
| 要评估能不能扛住真实业务 | [关键概念](/guide/concepts) → [实战](/cookbook/) |
| 只想知道某个 API 怎么填 | [参考手册](/reference/) |

## 写作计划

::: info 这份指南还在写
骨架和「开始」这一组已经落地，下面的分组按顺序补。没打勾的页面暂时可以看仓库里的 `docs/GUIDE.md`（旧的长文版，内容同源，拆完就退役）。
:::

- **开始**
  - [x] [介绍](/guide/introduction) —— 它是什么、解决什么问题、边界在哪
  - [x] [快速上手](/guide/quick-start) —— 5 分钟跑通一个能用的 agent
  - [x] [安装](/guide/installation) —— 装包、接线、TypeScript 与样式
  - [x] [存量项目迁移](/guide/migration) —— 一条小闭环、最少接线、未声明不兜底
  - [x] [界面语言与主题](/guide/theme-i18n) —— 默认英文、运行时切换、明暗模式与品牌 token
  - [x] [内联会话与智能动作入口](/guide/inline-agent) —— `AgentInline` + `v-task` / `pling.ask()`，多入口共享一段会话
  - [x] [React 接入](/guide/react) —— `usePlingTool` / `useAgentTool` / `usePlingRecord` / `usePlingScope` / `AgentDock`
  - [x] [原生 JS 接入](/guide/vanilla) —— `pling.tool` / `record` / `scope` / `state` / `dock`
  - [x] [跨适配器一致性](/guide/consistency) —— 三端共享的契约与回归方式
  - [x] [混合框架页面](/guide/mixed-framework) —— `createPlingPage()` + `shared`，一个页面一个 Agent 世界
  - [x] [页面投影（Shadow DOM / iframe）](/guide/projection) —— 组合树、坐标投影与同源 iframe 的显式共享
  - [x] [关键概念](/guide/concepts) —— 声明 / 快照 / 会话 / 动作 id / UI 原语
  - 聊天窗口支持 Markdown，见[快速上手](/guide/quick-start#跑起来之后看什么)
- **基础**
  - [x] 让元素能被操作：`v-tool` —— 见[快速上手](/guide/quick-start)与[存量项目迁移](/guide/migration)
  - [x] [自动派生（L1）](/guide/derivation) —— 一个声明都不写，框架自己认
  - [x] [交互声明覆盖率](/guide/coverage) —— 迁移时找出未声明控件
  - [x] [期望与等待](/guide/expectations) —— 异步动作，等它真的发生
  - [x] [时序与落定](/guide/timing) —— 滚动 / 动画：取快照前等页面停下来
  - [x] [长列表：视口外记录](/guide/offscreen) —— 知道 id 就直接操作，执行前自动滚动
  - [x] [跨上下文续接](/guide/cross-tab-continuity) —— 同一任务只有一个执行者；标签页 / 跨设备、跟随 / 接管 / 分叉 / 失权即停
  - [x] [复合动作](/guide/flows) —— 一次业务操作 = 1 个 tool（`steps`）
  - [x] [动作的参数：`params`](/guide/params)
  - [x] [参数语义：值域 / 动态选项 / 格式](/guide/params)
  - [x] [单元素操作序列](/guide/sequences) —— hover 原语 + 拖拽 / 上传 / 日期 / 图表写成 `steps`
  - [x] [流程失败续跑](/guide/resume) —— `resume` + `pling_resume_flow`：从失败那一步继续
  - [x] [人工接力](/guide/handoff) —— `handoff`：验证码 / 滑块 / 本人复核交还给人
  - [x] [页面反馈](/guide/feedback) —— `v-feedback` + ARIA：让模型知道校验为什么失败
  - [x] [工具钩子](/guide/hooks) —— 应用级 `HookRegistry`：执行前拦截、执行后改写回执
  - [x] 让模型读得到：`v-record` —— 见[安装](/guide/installation)与[区域语义](/guide/regions)
  - [x] 让模型知道此刻：[`useAgentState`](/guide/store-state)
  - [x] [Pinia / Vuex 状态视图](/guide/store-state) —— 白名单字段，不倾倒整个 store
  - [x] [区域语义（页面结构）](/guide/regions) —— `v-scope` 的 role / description / 层级，自动进提示词
  - [x] [页面身份（路由感知）](/guide/page-identity) —— Vue Router 零配置，自动读路径 / 标题 / 路由参数，跨页操作先确认「我在哪」
  - [ ] 划区域与探索：`v-scope`（裁剪与探索动作）
  - [ ] 可见性、可用性与原因
  - [ ] 行内动作折叠（你不用管，但要知道）
- **会话**
  - [x] 入口组件：`<AgentDock>` / `<AgentChat>` / `<AgentPanel>` —— 见[快速上手](/guide/quick-start)与[聊天组件参考](/reference/chat-ui)
  - [x] 模型配置与代理 —— 见[薄 Node 网关](/guide/node-gateway)
  - [x] [审批与信任分层](/guide/trust) —— `kind` / `confirm`：大多数项目不需要审批后端
  - [ ] 节奏与观测：事件流、遥测、最近操作
- **上线**
  - [x] [薄 Node 网关](/guide/node-gateway) —— 浏览器零密钥，鉴权 / 审计 / 限额在服务端
  - [x] [页面 agent 评测](/guide/evaluation) —— 动作过程 + 业务结果一起断言，脚本 / 真模型共用一套 cases
  - [x] [外部 Agent 接入](/guide/external-agents) —— Agent Surface：只暴露声明过的业务能力（实验）
  - [x] [生产部署蓝图](/guide/production-deployment) —— Postgres 事实来源、outbox、Redis 限流 / 重放、SSO 与两副本验收
  - [x] [发布与版本策略](/guide/release) —— 版本语义、tarball 检查、发布顺序与回滚
  - [ ] 限额与上下文预算
  - [x] 部署：测试期直连 → 生产走[薄 Node 层](/guide/node-gateway)
  - [ ] 排错与 FAQ
- **进阶**
  - [ ] 原理：说一句话之后发生了什么
  - [ ] 自己接运行时（不用 `<AgentDock>`）
  - [ ] 术语表
