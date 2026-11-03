# Pling 主线路线图

> 更新：2026-10-28
>
> 这份文档只回答一个问题：**接下来做什么、为什么先做、做到什么程度算完成。**
> 案例索引见 `docs/INDEX.md`；能力与用法见 `website/` 和 `docs/GUIDE.md`。

## 一、当前判断

Pling 已经证明了主路径：元素声明、页面快照、动作执行、确认闸门、人工接力和外部
Agent Surface 都能工作。下一阶段不再是继续堆能力，而是把框架推进到“可稳定上线、
可低成本接入、可安全开放”的状态。

主线顺序：

```text
模型链路稳定 → 开发者接入 → Surface 安全 → 多框架适配 → 文档与发布
```

Benchmark 暂时冻结。已有结果和失败样本全部保留，但不再作为当前主线。
BENCH-02 的结论只支持：在可比任务上 Surface 的步骤更少；**不支持**跨模型、
跨站点的普适 token 优势，也没有统计显著性。

## 二、决策原则

1. **一条主路径**：默认接入只需要安装、注册插件、声明动作；高级能力必须可选。
2. **默认安全**：缺鉴权 fail-closed，缺模型配置明确失败，不把危险操作静默放行。
3. **诚实失败**：错误必须可分类、可审计、可定位；不把基础设施故障伪装成模型成功。
4. **有界资源**：重试、轮数、上下文、请求体、超时都必须有上限。
5. **证据优先**：性能与能力结论必须能回到测试结果；没有证据就不扩大宣传。
6. **框架与业务分离**：框架只在 `packages/`，案例只在 `cases/`；历史不删除。

## 三、里程碑

### M1 · 模型链路稳定（P0，已完成）

**目标**：供应商的瞬时故障不直接毁掉一次用户任务，同时不产生无限重试或重复副作用。

已完成的第一个切片：

- [x] `@plingjs/server` 支持有界重试：408 / 425 / 429 / 5xx、网络失败、响应头超时。
- [x] 400 / 401 / 403 等确定性错误不重试。
- [x] 指数退避与 jitter，单次延迟有上限，并遵守上游 `Retry-After`（受上限约束）。
- [x] 流式请求只在上游响应头之前重试；一旦开始向浏览器透传，不再重放。
- [x] 错误响应统一携带 `code / message / requestId / retryable`。
- [x] 审计增加 `attempts / retryable / retryExhausted`，仍不记录 prompt、回复正文或密钥。
- [x] 网关测试覆盖成功重试、耗尽、非瞬时错误、客户端取消与配置校验。
- [x] Agent 读取统一错误体；网关标记 `retryExhausted` 时客户端不再重复放大预算。

后续：

- [x] 把重试预算暴露为清晰的运行时配置，并记录到 telemetry。
- [x] 增加一个可重复的故障注入集成测试（连续 5xx / 超时后恢复）。

**验收**：注入两次瞬时故障后任务仍能完成；确定性错误只请求上游一次；流式已输出后不重放；
所有失败都能从审计中看出尝试次数与是否可重试。

### M2 · 开发者接入与迁移（P0，已完成）

**目标**：现有 Vue 项目以最小、集中的改动接入；新项目不需要理解内部协议。

- 一条主路径：安装、注册插件、给元素声明 `v-tool`、悬浮问答入口。
- [x] 配置错误前置：缺 base URL；401 / 403 / 404、网络与 CORS 失败给出可操作提示（路由未挂载见下一项）。
- [x] 开发期覆盖率诊断：首次挂载自动提示未声明控件；描述 / 参数不足沿用声明期告警。
- [x] 迁移清单：只改模板标记和少量动作声明，不要求重写业务函数或引入 store。
- [x] 保持“未注册不兜底”，诊断只提示，不偷偷给 agent 增加能力。
- [x] 用 `cases/048-vue-migration-checklist` 在干净的 Vue 页面走完入口、声明、记录、问答入口与覆盖率检查。

**验收**：干净 Vue 项目按文档在几分钟内跑通；漏声明有明确诊断；新用户不需要理解 Surface 或网关内部。

### M3 · Surface 生产安全（P1，进行中）

**目标**：外部 Agent 能在企业允许的范围内工作，且企业保留最终控制权。

- [x] 已验证会话身份、动作作用域、过期与撤销检查（第一切片）。
- [x] 协议层按会话限流、`invoke` 防重放与元数据审计（第二切片）。
- [x] 委托凭证签发 / introspect / 轮换 / 撤销的参考生命周期（`cases/049-vue-delegation-credentials`）；token 哈希存储、服务端绑定 session / user / scope、跨用户拒绝与 Surface fail-closed 已覆盖。
- [x] 撤销 / 轮换的按用户 SSE 广播与请求前 introspect 兜底（`cases/050-vue-delegation-revocation`）；广播只含关联 id，token 不进入事件。
- [x] 多实例共享凭证持久化、签名会话与跨进程事件日志（`cases/051-vue-delegation-multi-instance`）；A 签发、B 调用，A 撤销后 B 的 SSE 与调用同时失效。
- [x] 可选集成包 `@plingjs/delegation`：稳定 store / event / identity port、内存适配器、浏览器客户端、Web HTTP+SSE handler 与 `SurfaceSession` 映射；052 用两个 Node 实例验证包化后仍保持 fail-closed，企业只保留存储、广播与身份适配器。
- [x] `@plingjs/delegation/testing` 适配器一致性套件：store 的 scope / 轮换 / 绑定 / 撤销 / 过期 / 安全视图与 event bus 的用户隔离 / 字段白名单 / 订阅者隔离可用同一组检查验证；052 的文件 store 已接入。
- [x] M3.2 生产适配蓝图：Postgres schema / 事务 / outbox、Redis 限流 / 重放、SSO、审计与两副本验收；`DelegationEventBus.publish()` 支持异步，handler 等待发布但把通知失败视为非致命。
- [x] M3.3a 分布式闸门 port：Surface 的 `rateLimit.limiter` 与 `replay.guard` 可注入共享适配器；适配器异常 fail-closed，默认内存实现不变；测试覆盖跨实例共享预算与原子防重放。
- [x] M3.3b 生产适配器参考：`cases/053-node-delegation-production-ports` 提供 Postgres store / 同事务 outbox、按实例游标的 outbox 总线、Redis 限流与防重放；PGlite 默认验证事务、回滚、事件隔离；真实 pg / ioredis 集成测试用环境变量开启。
- [x] M3.4 审计落库：Surface 增加 `onAuditError`，审计失败不再静默；`cases/054-node-surface-audit-log` 把元数据参数化写入 Postgres，验证敏感值不出库、失败不影响业务且可按 request / user / session 查询。
- [x] M3.5 审批与审计关联：`cases/055-node-approval-audit-link` 按 `requestId + capability + record + user + agent + session` 找回已消费 challenge，把公开 `approvalId` 写入 `surface_audit.approval_id`；审批证据只进审计、不进 Agent 响应，关联查询失败不改变业务结果。
- [ ] 真实登录态 / SSO 对接、生产消息系统、审计保留 / 分区 / 告警与企业合规策略。
- [ ] 复合流程的多审批关联、审批证据保留策略与高风险审计告警 / 复核闭环。
- 明确信任层级与审批回执流，补齐威胁模型。
- 统一 `describe / invoke` 的生产错误与能力发现约定。

**验收**：跨会话访问、重放、越权、过期凭证、审批绕过全部被拒绝；敏感值不进入模型上下文。

### M4 · 多框架适配（P1）

**目标**：同一套内核服务 Vue、React 与原生 JS，而不是复制三套框架。

- 先 React，覆盖企业存量；随后原生 JS，验证内核确实框架无关。
- 每个适配器独立成包，共享 core / agent / surface，不复制业务逻辑。
- 建立一致性测试：同一任务在不同适配器上行为一致。

**进度**

- **M4.1 React 最小闭环（已完成）**：`@plingjs/dom` 下沉为框架无关 DOM 执行层；
  `@plingjs/react` 提供 `createPling` / `PlingProvider` / `usePlingTool` / `useAgentTool`，
  注册随 ref 挂载、注销随卸载，闭包始终读取最新 render；元素动作与函数级工具复用
  core 的参数 / 权限 / 确认 / 执行流水线。案例 `056-react-todo-basic` 钉住受控输入、
  行内动作、未声明不兜底，以及 React / Vue 的动作契约一致性。
- **M4.2 React 问答入口（已完成第一刀）**：`AgentDock` / `AgentChat` 直接复用
  `@plingjs/agent` 的会话、确认、人工接力、事件流与 `toActivityRows`；
  「对话 / 最近操作」两个页签、推荐指令、未配置提示与限额读数均已落地。
  案例 056 已接真模型代理，React 侧没有第二套循环。
- **M4.2 React 记录与区域（已完成）**：记录归一化下沉到 `@plingjs/core`，
  `usePlingRecord` 实时读字段、`usePlingScope` 上报区域树并让子元素自动继承；
  案例 056 的 Todo 行与区域已进模型上下文。Vue 的 `v-record` 仍复用同一套归一化。
- **M4.2 React 只读状态（已完成）**：`usePlingState` 与 Vue 的 `useAgentState` 同义，
  每次快照重读最新闭包；`exposePlingState` 支持在 `main.tsx` 做应用级登记，
  老项目业务组件零改动。两者都只读，写入仍必须声明成动作；同 key 重复登记会报错，
  StrictMode 的重复挂载有测试兜底。案例 056 已把条数 / 未完成数 / 每条内容交给模型。
- **M4.2 React 可见性 / 遮挡裁剪（已完成）**：作用域与可见性控制器整体下沉到
  `@plingjs/dom`（Vue 保留兼容导出），React 的 `usePlingScope` 自动登记区域与
  探索动作，`usePlingTool` 按容器视口裁剪、被弹窗 / 遮罩盖住时给出原因；
  框架自己的聊天浮窗不算业务遮罩。案例 056 的列表已可滚动，演示了屏外裁剪。
- **M4.2 React 存在感（已完成）**：存在感控制器下沉到 `@plingjs/dom`（Vue 保留兼容导出）；
  React 执行动作时自动在真实目标上画光圈，handoff 期间保持 waiting 形态，
  `presence: false` 可一键关闭，也支持自定义 render。顺带补齐了 React `usePlingTool`
  的 `handoff` 声明（否则 waiting 形态没有来源）。
- **M4.2 React L1 自动派生（已完成）**：派生器下沉到 `@plingjs/dom`，Vue / React 共用候选、
  文案铸 id、行身份、危险词表、显式声明让路与 MutationObserver 合批。React 侧只需
  `createPling({ derive: true })`；`usePlingTool` / `usePlingRecord` 自动标记显式声明与行身份。
  案例 `057-react-todo-derived` 只保留输入框声明，按钮全部派生，并用一致性测试钉住两端契约。
- **M4.3 原生 JS 声明闭环 + 问答入口（已完成）**：新增 `@plingjs/vanilla`；`tool` / `action` / `record` / `scope` / `state`
  在元素挂载后显式声明并返回解绑函数。案例 `058-vanilla-todo-basic` 用普通 DOM + 本地数组
  验证动作、记录、区域、只读状态、探索动作与「未注册不兜底」；同时修掉一个真实顺序问题：
  DOM 先于 `createPling` 存在时，显式声明会先让派生器释放元素，再登记动作，不会撞 id。
  `pling.dock()` 提供不依赖 Vue / React 的浮动问答入口，直接复用 `@plingjs/agent` 的会话 /
  确认 / 人工接力 / 最近操作 / 限额；启动器与面板带 `data-pling-ui`，不会被 L1 派生收录。
- **M4.4 跨适配器一致性契约（已完成第一刀）**：新增 `cases/059-cross-adapter-contract`。
  同一份 Todo 业务分别挂到 Vue / React / Vanilla，用同一个执行器比较动作与记录投影、
  动态新增 / 删除 / 勾选、同名记录 id、未知动作 / 不可用 / 参数错误 / 危险确认与卸载清理；
  三端真实问答入口再由受控 LLM 验证流式增量、`final` 收口、取消保留半句与动作流水不重复。
  同时收敛原生浮窗入口：公开 API 只有 `pling.dock()`，`createDock()` 依赖内部 host，不再导出。
- **M4.5 混合框架页面（已完成第一刀）**：新增 `cases/060-mixed-framework-page` 与
  `@plingjs/dom` 的 `createPlingPage()`。Vue / React / Vanilla 三个适配器通过 `shared` 共用
  同一份 registry 与 scopes，各自保留声明、派生、存在感与生命周期；一个 `dock()` 能看到并
  连续操作三个岛。单岛卸载只清理自己的声明，跨岛动作 id 冲突 fail-closed。
- **M4.6 动作 id 自动命名空间（已完成第一刀）**：`@plingjs/dom` 新增 `createActionNamespace()`，
  三个适配器的 `createPling()` 接受 `namespace`。岛内继续写局部 `draft` / `submit`，注册时
  自动落成 `<namespace>/<id>`；带 `/` 的 id 视为完整引用，`pling_resume_flow` 保留固定 id；
  复合动作的 `steps[].action` 在绑定时固化，跨岛 dock 不会执行到错误的命名空间。案例
  `cases/061-mixed-framework-namespaces` 钉住同名动作复用、适配器级查询、复合动作与跨岛连续操作。
- **M4.7 MPA 整页导航连续性（已完成）**：`@plingjs/agent` 新增 `continuity.ts`，会话把
  目标 / 最近消息 / 事件 / 页面身份写成有界检查点，默认存同标签页 `sessionStorage`。下一个
  document 恢复历史时 system 按新页面重建；截断的 tool call 补「结果未知」而不是成功；
  审批、人工接力、DOM 引用与敏感真值不落盘；恢复策略为 `ask`（默认）/ `auto` / `off`，
  `auto` 也只发受控继续消息、仍走确认闸门，并用 `claimAutoResume()` 保证一个入口只消费一次。
  `returnOnDone` 默认关闭；开启后记录任务开始的 `startPage`，恢复任务产生 `final` 时由
  `claimReturn()` 给出一次同源返回目标，默认延迟 500ms 并用 `location.replace()` 返回，
  失败 / 取消 / 无 `final` 不返回。
  案例 `cases/062-mpa-continuity` 用列表页 → 详情页的真实整页导航验证，并覆盖三页串联、TTL、
  新标签页隔离、脱敏、自动续跑、完成返回与三端浮窗恢复。
- **M4.8 记录 / 区域 / 状态 key 命名空间（已完成）**：`@plingjs/dom` 的适配器级命名空间从
  动作 id 扩展到记录、区域与状态 key；行内动作的 action 头与 record 引用分别补全，
  `remove@item-1` 落成 `vue/remove@vue/item-1`。适配器用 `getRegistryNamespace()` 写
  `data-pling-scope` / `data-pling-record`，L1 派生 id、区域父链与探索动作共享同一份完整身份。
  案例 `cases/063-mixed-framework-key-namespaces` 让三个岛同时复用 `inbox` / `item-1` / `summary`，
  验证记录不再互相覆盖、状态 key 不再抛 `DUPLICATE_STATE_KEY`，且一个 dock 仍能连续操作三个岛。
- **M4.9 反馈 / 指引目标命名空间（已完成）**：namespace 继续覆盖 feedback id、反馈 scope、
  `v-guide-target` 与 `markGuideTarget()`；`handoff.steps[].highlight` 在绑定时固化为完整 id。
  反馈去重键改为按 scope 隔离，并让显式 `v-feedback` 优先于同元素 ARIA 自动收集。
  案例 `cases/064-vue-feedback-guide-namespaces` 用两个 Vue 岛复用 `required` / `focus` / `submit`，
  验证反馈并存、指引目标不冲突与 handoff 高亮不串岛。
- **M4.10 Shadow DOM / iframe 页面投影（已完成）**：`@plingjs/dom` 增加组合树查询、
  命中测试与 iframe 坐标投影；open Shadow DOM 内的动作继承宿主区域，同源 iframe 通过
  `sharePlingPageWithFrame()` / `waitForPlingPageFromParent()` 显式共享运行时；可见性、
  遮挡、滚动、存在感、反馈与覆盖率复用同一套投影。页面身份「先写者拥有」，嵌套子页面
  默认不覆盖顶层身份。closed shadow root 与跨域 iframe 保持不穿透。
  案例 `cases/065-vue-shadow-dom-projection`、`cases/066-vue-iframe-projection`。
- **M4.11 跨标签页任务驻留（已完成）**：`continuity: { scope: "browser" }` 用检查点 +
  执行租约决定唯一 owner；默认只读跟随 + 手动接管，旧 owner 失权即停。浏览器实现用
  `localStorage` + `BroadcastChannel` + Web Locks，缺 Web Locks fail-closed；
  检查点用 `compareAndSwap` 防丢写。`fork()` 复制为新任务，follower 直接发送即分叉，
  源任务 owner / revision / 租约不变。案例 `cases/067-cross-tab-continuity`、
  `cases/068-cross-tab-fork`。
- **M4.12 跨设备任务连续性（已完成）**：`scope: "remote"` 必须注入
  `ContinuityAuthority`；浏览器 HTTP client 复用同一契约，服务端 handler 从认证会话取
  `userId`，用服务端时间与原子租约裁决，SSE 只广播元数据；网络失败 / 失权一律 fail-closed。
  正式集成包 `@plingjs/continuity-http` 提供浏览器 authority、可 await 异步存储的 Web handler 与
  `ContinuityBackend` port；`/testing` 同时提供内存后端与 `run/assertContinuityBackendConformance`。
  案例 `cases/069-cross-device-continuity` 提供端到端接线，`cases/070-node-continuity-postgres`
  用 PGlite 真实执行 Postgres SQL，验证行锁并发接管、跨实例可见性、stale CAS、release 重认领与
  事件脱敏。生产 SSO、迁移、连接池、消息系统与定时清理仍由宿主实现。
- **M4 剩余边界（非阻塞）**：设备配对 / 扫码转移、跨设备审批与人工接力同步、内置 SSO、
  自动抢占。`@plingjs/continuity-http/testing` 的内存实现与案例 demo 登录不是生产后端。
  除非多个生产适配器证明需要，否则不新增内置数据库 / Redis 包，也不新增 `@plingjs/testing`。

**验收**：同一份动作语义、快照、确认和错误契约在三个适配器上通过统一测试。

### M5 · 文档与发布（P1，持续）

**目标**：外部开发者只靠文档和 npm 包即可完成接入与上线。

- `website/` 作为对外唯一文档真相：快速开始、Vue / React / JS、网关、Surface、审批、安全、排障。
- npm 发布、版本策略、CHANGELOG、安装冒烟测试与 CI。
- 在线 Demo 通过后端代理模型密钥；访问模式、预算与降级以 `docs/MODEL-ACCESS-01.md` 为准。
- Benchmark 结论整理成带边界的证据页，不夸大。

**验收**：从空目录按文档完成接入；`pack:check` 与安装冒烟通过；文档没有过期 API。

**进度**

- M5.1 发布链路已落地：根 `LICENSE`（Apache-2.0）、公开包统一 `license` / `repository` / `homepage` / `bugs`，
  `CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` 与 `website/releases/index.md` 已补齐。
- `pnpm release:check` 固化版本一致、内部依赖、许可证、仓库元数据与 CI 契约；
  `pnpm pack:check` 额外验证 tarball 不含 `src/` / `workspace:*`，并包含 README、LICENSE 与正确 manifest。
- CI 已修正为构建 `@plingjs/website`，并接入 `release:check`。在线 Demo、Benchmark 证据页与
  公开构建凭据扫描已落地；剩余工作是完成 Demo Gateway，并在真实 npm scope / GitHub 仓库上
  做一次非公开预发布演练。

### M6 · English-first 发布（P0，下一步）

**目标**：一个英文开发者从空项目开始，只靠 npm 包、英文文档和一个在线 Demo，
就能完成「声明页面动作 → 页面内 Agent 连续操作 → 生产接入」；同时公开面不暴露内部工作现场。

商业化的 Cloud / Enterprise / Gateway 本阶段**不写实现**，只保留产品文档与设计伙伴访谈。
先把 Community 与英文发布做好，否则商业化没有 adoption 基础。

#### E0 · English-first 基线

- [x] 许可证定稿：Apache-2.0；新增 `NOTICE`，发布包随包携带 LICENSE / NOTICE。
- [x] 确认 npm scope `plingjs`、GitHub `plingjs`、官网 `https://plingjs.dev`、仓库 `plingjs/pling`。
- [x] 确认公开仓库边界：剥离 `docs/`、`archive/`、`opensource/`；`cases/` 默认不导出，可用 `--with-cases` 显式加入。
- [x] 确认默认值：`en-US`、英文错误文案、错误码不翻译、中文作为第一优先翻译。
- [x] 确认错误码策略：见 `docs/ERRORS-01.md`。
- [x] 确认首批英文页面清单：见 `docs/GLOBAL-01.md` §3.2，共 15 页。
- [x] 确认公开代码注释 / 测试名 / commit message / issue 模板的英文规范。
- [x] 公开工作区导出：`scripts/export-public.mjs`，已生成 `/Users/mac/Workspace/Projects/plingjs-public`。
- [x] 确认模型访问边界：公开 Demo 不在聊天窗口收集模型配置；本地直连、服务端网关、
  企业 BYOK 与外部 Agent 的分工见 `docs/MODEL-ACCESS-01.md`。

**验收**：上述决策有书面结论，不再阻塞后续实现；`LICENSE`、`NOTICE`、`README`、包 manifest、
`release:check` 与实际选择一致；公开目录不含 `docs/`、`archive/`、`opensource/`。

#### E1 · 共享 UI 基础层

- [x] 盘点所有用户可见文案：按钮、空状态、确认、错误、ARIA label、占位符；三端统一收敛到 `@plingjs/ui`。
- [x] 新增极薄的 `@plingjs/ui`：locale registry、`en-US` / `zh-CN` message catalog、theme token。
- [x] 主题 token：颜色、背景、文字、边框、圆角、阴影、字体（z-index 仍由各适配器常量管理）。
- [x] Vue 接入 `createPling({ ui: { locale, theme, classNames } })`。
- [x] 主题支持 `light / dark / auto`；CSS 变量可覆盖；不引入 Shadow DOM / CSS-in-JS 运行时。
- [x] 新建案例 `cases/071-vue-english-ui`：默认英文、语言切换、明暗切换、CSS 变量覆盖。
- [x] 内联会话 `AgentInline` + 人使用的任务入口 `v-task` / `pling.ask()`：多个业务入口共享一段会话，
      任务入口不进入工具清单；`AgentDock` 收敛为定位外壳；案例 `cases/072-vue-inline-smart-actions`。
- [x] 消息 key 完整性测试：中文 / 英文 key 集合一致。
- [x] 运行时错误 / diagnostics 的本地化，以及稳定错误码到 message key 的映射测试。

**验收**：默认英文；切换中文不刷新页面；`auto` 跟随系统主题；企业可用少量 CSS 变量完成品牌化；
未配置语言时不会出现硬编码中文。

#### E2 · 三端对齐

- [x] React / Vanilla 复用同一套 message key 与 CSS token。
- [x] 三端都不依赖 Vue；不复制执行逻辑。
- [x] 增加跨适配器 UI / theme / locale 契约测试（`cases/074-cross-adapter-ui-theme`）。
- [x] 更新 `AgentDock` / `AgentChat` / Vanilla dock 的文档与示例。

**验收**：同一份文案 key、同一套 token 在三端行为一致；`pnpm check` 无边界违规。

#### E3 · 英文文档与发布

- [x] VitePress locale 架构：英文为 source of truth，中文 `/zh`；Tier 2 路由留到 E4。
- [x] 首批英文页面：首页、Introduction、Quick Start、Installation、Core Concepts、Vue / React / Vanilla、Chat UI / Theme / i18n、Release。
- [x] locale 切换、搜索、`hreflang`、canonical 与 sitemap；当前公开页面均有中英成对正文。
- [x] 翻译状态使用 frontmatter 与 `docs:check` 校验，不把内部状态徽章展示给读者。
- [ ] Tier 2 未翻译页面的英文回退策略与测试。
- [ ] Tier 2 先建立 locale 配置和 UI 文案槽位，不要求首发即全量文档翻译。
- [x] 英文 README 与英文 landing page；60 秒演示尚未单独制作。
- [x] 在线 Demo 第一版：`examples/` 精选示例 + 源码/运行页双栏 + 确定性脚本模型（无需 Key）。
- [ ] 在线 Demo 扩展：Agent lens（模型此刻看到的上下文）、第三个端到端示例、移动端走查。
- [ ] 在线 Demo 的 Demo Gateway：复用 `createPlingGateway()`，固定上游与模型，密钥放
  Secret Manager；外层实现签名匿名会话、IP / 会话 / 全局限额、会话预算与 kill switch。
- [ ] Demo UI 不提供 `baseUrl` / `model` / `apiKey` 输入；无 key 或额度耗尽时明确降级到脚本模型，
  并保留“非实时模型”状态标记。**第一版已固定使用脚本模型，并明确标注；Live Gateway 仍待接入。**
- [x] 公开构建守卫：Demo 构建完成后读取本地环境变量与常见凭据形态，扫描产物且不输出密钥值。
- [x] 「为什么不是 browser-use / 视觉点击 / 后端直连」的定位页（Surface vs DOM, Playwright, and vision）。
- [x] Benchmark 结论页，明确边界，不夸大普适 token 优势。
- [x] `pnpm release:check`、`pnpm pack:check`、VitePress build 与教程 tarball 安装冒烟。
- [ ] 做一次非公开 npm / GitHub 预发布演练。

**验收**：英文 Quick Start 可从空目录跑通；中文入口不破坏；未翻译页不 404；文档无死链；
外部开发者按英文文档完成接入；Demo 可用；安装 tarball 与类型检查通过；无密钥泄漏。

#### E4 · Tier 2 语言与生态扩展（发布后 P1）

- [ ] 6 个 Tier 2 UI locale 全量补齐。
- [ ] 首批高价值文档页面翻译，其他页面英文回退。
- [ ] 翻译覆盖率与 stale 检查进入 CI。
- [ ] RTL 单独立项，不与首批语言混做。

**验收**：语言切换可用；未翻译内容明确标记；不会因翻译缺失阻断使用。

## 四、暂缓与支线

- Benchmark 扩测：更多站点、更多重复、独立提高 `maxTurns` 的对照实验。等 M1 稳定后单独开目录。
- Pinia / Vuex 自动 store 适配：状态仍只暴露对 agent 有意义的只读视图。
- 装饰性动效、复杂复合交互：不影响主路径稳定性前不做。
- 任何历史案例、失败结果和证据目录：只移动或归档，不删除。
- Pling Cloud / Enterprise / Surface Gateway 的商业实现：先做设计伙伴访谈、付费 Pilot 与产品文档，不写控制面代码。
- 全量 Tier 2 文档翻译、主题市场、Agent 认证体系：等英文首发完成并有真实使用数据后再做。

## 五、当前下一步

当前只做一条主线：**M6 · English-first 发布**。商业化产品只做文档与访谈，不写实现。

建议的执行顺序：

1. **E0 决策周**：许可证、公开仓库边界、默认语言与品牌主体一次定清楚。
2. **E1 收尾**：运行时错误 / diagnostics 的稳定 message key 映射。
3. **E3 英文发布**：VitePress locale 架构 + 首批英文页 + 中文 `/zh` 迁移 + Demo / 预发布。
4. **E4 语言扩展**：Tier 2 UI 文案与高价值文档翻译。

每一步都遵守：先说明要做什么 → 新建独立案例或小范围改动 → 给出验证方式 → 更新
`docs/GUIDE.md` 与 `website/` → 再进入下一步。商业化的 Cloud / Enterprise / Gateway
在 M6 完成前不进入代码主线。
