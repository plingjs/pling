# 案例索引（INDEX）

> 记录每个文件夹是干什么的。**新增 / 移动案例后必须更新此表。**
> 每个案例自带教程：`cases/<folder>/docs/TUTORIAL.md`（介绍 / 快速上手 / 详细功能 / API 参考）。

**对外教程：[`content/tutorial/`](../content/tutorial/) + [`website/`](../website/)。**
英文是 source of truth，中文逐篇对应；页面路由与正文引用由 `docs:check` 校验。
[`docs/GUIDE.md`](./GUIDE.md) 是仓库内的完整教程与迁移期长文，框架新增能力时仍需同步（规则见其 §13.2）。
想知道某一版为什么这么改，看对应案例的 `TUTORIAL.md`。

**教程能力覆盖：[`docs/TUTORIAL-CAPABILITY-MAP.md`](./TUTORIAL-CAPABILITY-MAP.md)。**
记录每项框架能力应进入教程主线、Reference、Recipe 还是案例，并标出尚未有承载位置的产品缺口。

**公开发布：[`docs/RELEASE-01.md`](./RELEASE-01.md)。**
记录公开仓白名单、npm 通道、Cloudflare 与 VPS 拓扑、逐步验收和回滚方式。

## 仓库结构

```
packages/   框架（唯一真相）      core = 框架无关内核；ui = 框架无关语言与主题契约；dom = 框架无关 DOM 执行层；agent = agent 层；server = 薄 Node 网关；surface = 外部 Agent 协议；delegation = 委托凭证集成包；continuity-http = 跨设备连续性 HTTP 集成包；vue = Vue 适配器 + 界面；vue2 = Vue 2.7 适配器；react = React 适配器；vanilla = 原生 JS 适配器
cases/      业务案例（零框架代码） 008 起
website/    文档站（VitePress）    对外文档的唯一真相：指南 / 参考 / 实战 / 深入
archive/    历史快照（001–007）   框架收敛前的逐版证据，只读
scripts/    仓库守卫脚本           边界检查：框架不碰业务、业务不含框架实现
```

规则见根目录 `AGENTS.md`。一句话：**框架只在 `packages/` 演进，业务只在 `cases/` 演进，历史进 `archive/`。**

## packages/ —— 框架

| 包 | 内容 | 教程/说明 |
| --- | --- | --- |
| `@plingjs/core` | 类型契约 / 注册表（动作 + **记录 records** + **页面反馈 feedback** + **区域 `RegionRole` / `ScopeInfo` / `ScopeDeclaration`** + **长列表 `recordIds` / `recordIdsTotal` / `offscreenRecordActions`**）/ **等待与期望（`waitFor` / `Expectation`）**/ UI 原语 / **声明式参数（`params` → JSON Schema + 规整 + **值域 / 动态选项 / 范围 / 长度 / 正则 / 真实日期**）** / **id 工具（`actionShapeOf` / `rowRefOf` / `toolNameOf`）** / 权限 / 单动作执行流水线（`createExecutor`，含**变更证据 `changed`** + **视口外动作 `Binding.reveal` → settle → 复查**）+ **快照 diff（`diffSnapshots` / `describeDiff`，含 feedback 差异）** + 简单循环（`createRuntime`）+ 状态有界序列化（`sanitizeState`）+ **「页面还在动」的共同计数（`pending.ts`：`beginPending` / `pendingCount` / `whenIdle`）** + **复合动作（`flow.ts`：`FlowStep` / `renderTemplate` / `describeFlow` / `MAX_FLOW_DEPTH`；执行流水线的第 6 步分叉成 `runFlow`）** + **人工接力（`HandoffSpec` / `HandoffGate` / `DEFAULT_HANDOFF_TIMEOUT`；声明 handoff 的动作不执行 run、不叠加确认）** + **分步引导（`HandoffStep` / `GuideTarget` / `declareGuideTarget` / `markGuideTarget`；逐步移动高亮，非动作元素也能被圈出）** + **页面反馈（`FeedbackDeclaration` / `FeedbackView` / `declareFeedback` / `FeedbackLimits`：动态 message / field / severity、区域裁剪、有界）** | `packages/core/README.md` |
| `@plingjs/ui` | **框架无关 UI 契约**：`en-US` / `zh-CN` message catalog、`resolveLocale()`（显式语言 / opt-in `auto`）、`translate()`（插值 + 英文回退）、`light` / `dark` / `auto` theme token、`--pling-*` CSS 变量与 `PlingClassNames`；Vue / React / Vanilla 共用，不含框架、DOM 或第二套状态 | `packages/ui/README.md` |
| `@plingjs/agent` | 会话循环（含**纯聊天模式**：不绑页面 + **`turnsUsed` 轮数读数**）/ 上下文组装（动作 + **区域树 `renderPageStructure` / 动作区域路径** + **行数据 `renderRecords`（带序号）** + **可引用记录 id 索引 `renderRecordIds`** + **页面反馈 `renderFeedback`（message / field / 严重级别 / 区域）** + **行内动作折叠 `modelActions`（覆盖 `offscreenRecordActions`，整类不可见仍出模板）** + 参数 schema + 不可用 + 状态）/ 模型协议（id↔name + **折叠模板 `templates`**：`record` 参数 → 拼回真实 id；不可见成员照旧登记）/ **成功回执的 `changed` 进模型上下文与「最近操作」** / **`EXPECTATION_FAILED` 的可行动提示** / **落定 `defaultSettle`（S4b：宏任务 → 等页面停下来 → 一帧）** / 确认闸门 / 钩子 / 观测（含 `clear()`）/ **评测（`runEvaluation`：动作过程 + `verify` 业务结果 + `maxToolErrors` + 异步 reset + events/metrics；`formatReport`）** / 脚本模型 / 真模型适配器（OpenAI 兼容 `/chat/completions`）/**模型配置**（`config.ts`：默认值←环境变量←显式，三层合并 + 限额校验 + 就绪提示）/**人工接力**（`handoff.ts`：`HandoffQueue` / `PendingHandoff` / **`step` 与 `nextStep` / `previousStep` / `moveStep`**；循环的 requested / completed / cancelled / timeout 事件）/**会话接线**（`runtime.ts`：`createAgentRuntime`）/**复合动作的模型侧**（清单与工具描述里的 `流程: N 步`、`betweenSteps` 接线、`STEP_FAILED` 的可行动提示、「最近操作」的逐步明细） | `packages/agent/README.md` |
| `@plingjs/server` | 薄 Node 层（S11）：OpenAI 兼容代理（`/chat/completions`）/ 服务端密钥 / 鉴权钩子（缺失时 fail-closed）/ 固定上游与模型白名单（防 SSRF）/ 请求体与超时限额 / **瞬时故障有界重试（`retry`，含 `attempts` / `retryable` 审计）** / 审计元数据（不含 prompt / 回复正文）/ SSE 原样透传；Web `Request → Response` 处理器 + `toNodeHandler()` | `packages/server/README.md` |
| `@plingjs/surface` | **Agent Surface 协议内核（0.1）**：把现有 registry 投影成 `describe` 能力清单与有界上下文；`invoke` 原样走 executor；不复制权限、不做传输、不暴露通用 DOM 操作；支持能力 allowlist、版本校验、未知/未暴露能力 fail-closed | `packages/surface/README.md`、`docs/SURFACE-01.md` |
| `@plingjs/delegation` | **可选委托凭证集成包**：稳定 `DelegationStore` / `DelegationEventBus` / `DelegationIdentity` 契约、内存适配器、`SurfaceSession` 映射、浏览器客户端、Web 标准 HTTP/SSE handler；`@plingjs/delegation/testing` 提供 store / event bus 适配器一致性套件；不包含数据库、Redis、SSO 或业务授权 | `packages/delegation/README.md`、`cases/052-vue-delegation-package`、`docs/SURFACE-01.md` |
| `@plingjs/continuity-http` | **可选跨设备连续性集成包**：浏览器 HTTP `ContinuityAuthority`、Web 标准 `Request → Response` handler、可同步 / 异步的 `ContinuityBackend` 与 `ContinuityIdentity` port、稳定错误码；`@plingjs/continuity-http/testing` 导出单进程内存后端与后端一致性套件。不包含数据库、Redis、SSO、UI 或第二套执行权逻辑 | `packages/continuity-http/README.md`、`cases/069-cross-device-continuity`、`cases/070-node-continuity-postgres`、`docs/CONTINUITY-02.md` |
| `@plingjs/dom` | **框架无关 DOM 执行层**：UI 原语（click / type / select / press / hover / scroll / navigate）、目标解析、可用性判定、滚动观察与 `scrollElementIntoView`、**作用域可见性控制器（活跃区域 / 容器视口裁剪 / 命中测试遮挡判定 / 探索动作）**、**存在感控制器（动作高亮 / waiting / 自定义 render / 共享层级常量）**、**L1 自动派生器（候选元素 / 文案铸 id / 行身份 / 危险词表 / 显式让路 / MutationObserver 合批）**、**适配器级身份命名空间（`createActionNamespace` / `getRegistryNamespace`：动作 / 记录 / 区域 / 状态 key / 反馈 / 指引目标）**、**页面投影（open Shadow DOM 组合树；同源 iframe 运行时共享 / 矩形与点坐标投影 / 跨层滚动）**；Vue、React 与 Vanilla 共用同一套执行与感知语义，不含框架概念 | `packages/dom/README.md` |
| `@plingjs/vue` | `createPling` / `v-tool`（含字符串简写 `v-tool="'说明'"`、**`params` 带参数的动作**、**`expect` 成功判据**、**视口外目标自动 `reveal`**）/ **`v-record`（把 `v-for` 的一行变成可读记录）** / **`v-feedback`（显式页面反馈 + ARIA 自动收集：role alert/status、aria-live、aria-invalid）** / **`v-scope`（区域裁剪 + `role` / `label` / `description` / `parent` 页面结构）** / **`v-guide-target`（加入只定位目标清单，不进入可执行动作清单）** / `useAgentState` / **`inspectCoverage()`（区分直接声明 / 派生 / 分组 / 只定位 / 缺失控件）** / 实时时钟与时区上下文 / 目标解析 / 可见性裁剪 / **滚动观察器（`scroll.ts`：capture 监听 + 续期 + `prefers-reduced-motion` + `scrollElementIntoView`）** / `AgentPanel` / `AgentChat`（人工步骤进度与上一步 / 下一步）/ **复合动作声明**（`v-tool` 的 `steps` → `primitive: "flow"`，不挂 `run`）/ **`AgentDock`**（自接线入口：默认右下浮窗，或 `layout="sidebar"` 的视口侧栏；收起保留历史与 launcher；≤720px 退化浮层；面板两个页签：对话 / **最近操作**，底部读数分开报「本轮 / 累计」）/**人工接力**（`v-tool.handoff` + `<AgentChat>` 接管条 + `<AgentDock>` 自动接线）/**分步人工引导**（`handoff.steps` + 逐步高亮 + 步骤队列） | `packages/vue/README.md` |
| `@plingjs/react` | **React 适配器**：`createPling`（含 `derive`）/ `<PlingProvider>` / `usePling` / `usePlingTool`（ref 挂载即注册、卸载即注销、闭包始终最新；含 `params` / `expect` / `handoff` / 复合 `steps`）/ `useAgentTool` / `usePlingRecord`（每行记录，字段实时读）/ `usePlingScope`（区域语义 + 自动继承 + 自动活跃 / 探索动作）/ `usePlingState`（只读状态视图）/ `exposePlingState`（应用级登记）/ `usePlingFeedback`（显式页面反馈 + ARIA 自动收集）/ `usePlingGuideTarget`（只高亮、不注册动作）/ `pling.ask` / `pling.task` / `pling.inspectCoverage()` / 动作存在感 / `<AgentDock>`（对话 + 最近操作 + 调试 / 人工接力，`layout="sidebar"` 可选）/ `<AgentInline>` / `<AgentChat>` / `pling.derived()`；页面身份由应用在路由变化时调用 `registry.setPage()`；复用 core 的执行契约与记录归一化、`@plingjs/dom` 的 DOM 原语 / 可见性 / 存在感 / 派生器、`@plingjs/agent` 会话层 | `packages/react/README.md`、`cases/056-react-todo-basic`、`cases/057-react-todo-derived` |
| `@plingjs/vue2` | **Vue 2.7 适配器**：`createPling` / `Vue.use(pling.plugin)` / `v-tool` / `v-scope` / `v-record` / **`v-guide-target`** / `useAgentState` / `useAgentStoreState` / `pling.dock()` / `pling.inspectCoverage()`；指令只把 Vue 2.7 的生命周期与元素接到共享 DOM 运行时，不复制执行逻辑。`v-feedback`、`v-task`、模型设置 UI、调试检查器与路由页面身份仍未提供 | `packages/vue2/README.md`、`cases/078-vue2-todo-basic` |
| `@plingjs/vanilla` | **原生 JS 适配器**：`createPling`（含 `derive` / `agent`）/ `tool(element, options)` / `action(options)`（函数级动作）/ `record(element, value)` / `scope(element, options)` / `state(key, source, options?)` / `dock(options?)` / `setActiveScopes` / `derived()` / `destroy()`；元素挂载后显式声明，返回解绑函数；执行、可用性、可见性、遮挡、目标解析与存在感全部复用 core / dom；浮动问答入口复用 agent 的会话 / 确认 / 接力 / 最近操作 / 限额；不含 Vue / React | `packages/vanilla/README.md`、`cases/058-vanilla-todo-basic` |

**S10a 追加**（页面身份）：`@plingjs/core` 增加 `PageView` / `normalizePage()` / `snapshot().page` 与 page diff；
`@plingjs/agent` 增加 `renderPageIdentity()` / `ContextOptions.maxPageChars`，并把页面身份排在动作清单之前；
`@plingjs/vue` 增加 `page.ts`（`createPageTracker()`，监听 history / popstate / hashchange / router / 标题）与 `createPling({ page })`；
`<AgentPanel>` 显示模型读到的当前页面。`page` 只读，不产生动作；query 默认不暴露。

设计文档（`docs/`）：`VISION.md`（方向）· `ARCHITECTURE.md`（分层）· `AGENT-01.md`（agent 层）·
**`TASK-01.md`（Guided Tasks / 引用查找 / API-backed 能力）** · `STATE-01.md`（状态暴露）· **`PERCEPTION-01.md`（感知/行为能力清单 + S1–S6 路线，进行中）** ·
**`CONTINUITY-02.md`（跨标签页 / 跨设备的会话驻留与执行租约）** ·
**`UI-01.md`（内核视觉与交互合同）**。

框架的能力是各版案例沉淀下来的，逐版论证见 `archive/`：

| 能力 | 来自哪一版 |
| --- | --- |
| 内核与适配器分层 | 001 |
| 注入优先、DOM 模拟兜底（保真度的由来） | 002 |
| 元素级 `v-tool` 声明 | 004 |
| `fidelity` / `scope` / `press` 原语 | 005 |
| `v-scope` 自动作用域 + 快照元信息 + 探索动作 | 006 |
| 动作目标自动定位（`Fidelity: auto`） | 007 |
| **agent 层**：循环 / 上下文组装 / 确认闸门 / 钩子 / 观测 / 评测 | 009（范式来自 `opensource/lesson13-production`） |
| **状态暴露**：`useAgentState` + 有界序列化 + 每轮进 `<page_data>` | 010 |
| **迁移成本量化**（无新框架能力）：存量项目接入要动几个文件 / 几行，用脚本量出来 | 011 |
| **最小闭环**：接入 2 行 + 每元素一个 `v-tool`，聊天里一句话多步操作页面；`v-tool` 字符串简写 | 013 |
| **接入成本收敛**：配置与会话接线进框架（`config.ts` / `runtime.ts`），页面里只剩一个 `<AgentDock />` 标签 | 014 |
| **层叠（S1②③）**：遮罩下的动作不可用且**原因可读**（祖先 `inert` / `aria-hidden` / `hidden` + 命中测试） | 015 |
| **浮窗里的「最近操作」+ 每步最小间隔可配**（`minActionIntervalMs`：一批里的动作不贴着执行） | 015 的 demo（反馈来自实测） |
| **记录（行数据）**：`v-record` → `v-for` 的每一行进快照（字段实时读、有界序列化、与区域同链裁剪）；读（字段）与写（行内动作）对称 | 016（S2a） |
| **带参数的动作（`params`）**：一条动作管多行（`O(行×2)` → `O(1)`）；参数校验在权限决策之前；行数据带序号 | 018 |
| **行内动作折叠（S2b）**：同类行内动作（≥2 且该行有 `v-record`）在清单里折成**一条带 `record` 参数的动作**，执行时拼回真实 id —— `O(行×动作)` → `O(动作)` | 018（S2b） |
| **变更证据（S3）**：每次动作成功带回**执行前后快照的 diff**（新增 / 删除 / 改了哪几行 + 顺序 + 动作与状态），「执行成功但没效果」第一次可判定；「没观察到变化」显式告警（并注明只覆盖快照里有的东西） | 019（S3） |
| 记录**顺序 = 页面上的顺序**：Vue 批量挂载会把登记顺序打乱（实测新行倒着创建），适配器报「页面位置」、core 按它排 | 017（S2a 的补丁，todo 案例实测） |
| **L1 自动派生**：什么都不写，框架从 DOM 认出原生可点元素（`button` / `a[href]` / `input[type=submit\|button\|reset]`），按文案推 id（词表给动词、`v-record` 给行身份）与说明，标 `source: "derived"`；危险文案标 danger；显式 `v-tool` 覆盖它、`data-pling-ignore` 排除子树 | 020（L1） |
| **期望（S4）**：动作可声明**成功判据** `expect`（`{ desc, check, timeout? }`），执行流水线在 `run` 之后等它成立再下结论（默认 2s，超时 → `EXPECTATION_FAILED`「已经执行，但没等到期望的结果」）；`@plingjs/core` 导出 `waitFor`；注入的 `run` 从此**真的会被 await**；成功回执里多一句 `expect` | 021（S4a） |
| **落定升级（S4b）**：`settle` = 宏任务 → 等页面**停下来**（`pending.ts` 的计数 + `scroll.ts` 的滚动观察器）→ 一帧；平滑滚动的三个连锁误判消失，业务侧一行「等」都不用写 | 022（S4b） |
| **复合动作（S6a）**：`v-tool` 的 `steps` —— 一条流程对模型是 **1 个 tool**（标签 `流程:N 步`），内部按写死的顺序走**已注册的动作**；**逐步解析**（弹窗里的按钮那时才存在）、**一次确认**（风险取最严那档）、**一份证据**、失败中断并如实说「做到第几步、前面已生效」；**真模型直接选流程**（系统提示第 13 条 + opt-in 用例） | 023（S6a / S6a-model） |
| **薄 Node 网关（S11）**：`@plingjs/server` 的 `createPlingGateway()` —— OpenAI 兼容代理、服务端密钥、鉴权钩子（缺失 fail-closed）、固定上游 / 模型白名单、请求体与超时限额、审计元数据、SSE 透传；案例增加单账号登录与 HttpOnly 会话 Cookie | 031（S11 / M3 第一切片） |
| **交互声明覆盖率诊断（M3）**：`pling.inspectCoverage()` 扫描挂载范围的交互控件，统计直接声明 / L1 派生 / 容器级关联 / 未声明；只读，不注册动作 | 032（M3 覆盖率切片） |
| **页面 agent 评测（M3）**：`runEvaluation()` 同时断言动作过程、回答事实、工具错误预算与 `verify` 业务结果；支持异步 reset、事件错误统计与逐条 metrics；脚本模型和真模型共用同一套 cases | 033（M3 评测切片） |
| **长列表视口外记录（S12）**：`recordIds` 给出活跃区域内可引用 id；不可见行内动作进 `offscreenRecordActions`；折叠模板覆盖整类不可见成员；执行前自动 `reveal` → `settle` → 复查，未授权不滚动、滚不到不执行 | 034（S12 视口外记录） |
| **存在感（S13）**：执行动作时自动高亮真实目标（零声明）；`handoff` 期间持续高亮，直到用户完成；一个 `presence` 开关可关可换画法 | 035（S13 存在感） |
| **敏感数据（S14）**：字段名照留、值出站前换掉；`token` 模式下模型只看到 `{{p:…}}` 代号，仍能把它填进动作参数，执行前一刻才还原真值；出站文本反向脱敏；聊天里给用户还原真值（渲染层，历史仍是代号） | 036（S14 敏感数据） |
| **函数级工具（S15）**：`useAgentTool` 注册**没有 DOM 元素**的工具；复用参数校验 / 敏感值还原 / 确认闸门 / 审计 / 事件；`run` 的返回值经有界序列化进回执 `data`；`available` 字符串作为原因；组件卸载自动注销 | 037（S15 函数级工具） |
| **工具钩子（S16）**：`HookRegistry` 在执行前拦截、执行后替换结果；模型收到 `HOOK_BLOCKED`，事件流留下 `blocked` | 038（S16 工具钩子） |
| **Pinia / Vuex 状态视图**：`useAgentStoreState()` 用字段白名单读 store；Pinia 读 state / getter，Vuex 读 state → getters；selector 支持改名 / 换算 / 嵌套；字段错误接入期即报；返回注销函数 | 039（store 状态视图） |

## cases/ —— 业务案例

| 编号 | 文件夹 | 业务 | 用到的框架能力 | 状态 |
| --- | --- | --- | --- | --- |
| 008 | `cases/008-vue-order-admin` | 订单后台：搜索 / 状态筛选 / 排序 / 42 行列表 / 操作审计日志 | `@plingjs/vue` 全量（声明、自动作用域、保真度阶梯、`AgentPanel`） | 已完成（8 业务测试 + 教程） |
| 009 | `cases/009-vue-order-admin-agent` | 008 的业务 + **agent 闭环**：一句话 → 多步操作 → 业务真的改变 | `@plingjs/agent` 全量（循环、确认闸门、钩子、观测、评测、脚本模型、页面落定）+ `<AgentChat>` | 已完成（19 测试 + 教程） |
| 010 | `cases/010-vue-order-admin-state` | 009 的业务 + **状态暴露**：agent 还知道「页面此刻是什么样」（筛选 / 搜索 / 排序 / 筛剩几条），并据此少做无用动作 | `useAgentState` + 有界序列化 + `<page_data>` + `<AgentChat>` | 已完成（24 测试 + 教程） |
| 011 | `cases/011-vue-legacy-migration` | **迁移演练**：造一个真实感的存量项目（Pinia + 自研组件库 + 13 个业务源码文件，零 Pling 依赖），迁到 `src/` 并量化成本 | 同上（`v-tool` / `v-scope` / `useAgentState`）+ 迁移量化脚本 | 已完成（14 测试 + 教程） |
| 012 | `cases/012-vue-todo-complete` | **基线对照 + 首次接入**：完整版 Todo（新增 / 勾选 / 内联编辑 / 删除 / 批量 / 筛选 / 搜索 / 优先级 / 持久化）保持零框架改动；外面加一层**纯聊天**入口（`agent.config.ts` 配模型，会话不绑页面） | `@plingjs/agent`（`createOpenAiLlm` + `createLlmChain` + `createLocalSession` 聊天模式）；**不含** `@plingjs/vue` | 已完成（56 测试 + 教程） |
| 013 | `cases/013-vue-todo-agent` | **最小闭环**：012 的业务原样（逻辑零改动），4 个组件加 `v-tool`；聊天里一句话 → 连续多步 → 业务真的改变 | `@plingjs/vue`（`v-tool` + `AgentChat`）+ `@plingjs/agent`（`registry` + 确认闸门） | 已完成（57 测试 + 教程） |
| 014 | `cases/014-vue-todo-dock` | **接入成本收敛**：013 的业务原样（逻辑零改动，只多了 1 处 `confirm: true` 声明），把 `App.vue` 里的接线搬进框架 —— 页面里只剩一个 `<AgentDock />`；入口回到悬浮按钮 + 抽屉 | `@plingjs/vue` 的 `<AgentDock>` + `@plingjs/agent` 的 `createAgentRuntime` / `resolveAgentConfig` + **声明式确认**（`v-tool` 的 `confirm`） | 已完成（52 测试 + 教程；真模型 2 个默认跳过） |
| 015 | `cases/015-vue-order-admin-overlay` | **层叠**：010 的业务 + 一个真实编辑弹窗。弹窗打开时底层整片页面的动作不可用（连搜索 / 筛选也被盖住），原因可读；弹窗自己的动作照常可用。demo 已改成**浮窗 + 演示控制台**：业务侧只剩一个 `<AgentDock />` | `inert` / `aria-hidden` 语义信号 + `scopes.coverOf` 命中测试 + 快照 `unavailable`（同形状折叠）+ `v-tool` 的 `available` + `AgentDock` 的「最近操作」页签 + `minActionIntervalMs` | 已完成（42 测试 + 教程） |
| 016 | `cases/016-vue-order-records` | **记录（S2a）**：015 的业务 + **一行** `v-record="order"`。模型从「只能照着动作清单点名」变成**读得到每行的字段**，于是能回答「找出金额最高的那一笔」这种基于数据的问题。42 行 × 3 个行内动作 = 126 个 id（只能截断），记录则是 O(字段) 且明说「还有 N 条」 | `v-record`（傻瓜式 / 完整写法）+ core 的 `declareRecord` / `RecordLimits` + `renderRecords` + `<AgentPanel>` 的行数据读数 | 已完成（51 测试 + 教程） |
| 017 | `cases/017-vue-todo-records` | **记录（S2a）的 todo 版**：014 的业务 + `TodoItem.vue` 里的一行 `v-record`（只挑 内容 / 已完成 / 优先级 三个字段）。模型因此能「把优先级最高的一件事标记完成」「把『给猫买猫粮』改成高优先级」——决策来自数据，不是脚本写死的 id | `v-record`（完整写法 = 挑字段）+ `RecordDeclaration.order`（顺序按 DOM）+ core 的 `RecordLimits` + `renderRecords`（提示里的例子从当前快照现取） | 已完成（62 测试 + 教程） |
| 018 | `cases/018-vue-todo-sort` | **拖拽排序（顺序 = 感知）+ 带参数的动作 + 行内动作折叠（S2b）**：017 的业务 + 一个拖拽手柄 + `todos.moveToIndex`。拖完之后模型看到的顺序**就是新的**（记录按 DOM 位置排，不需要「同步顺序」这种代码）；列表上**一条** `reorder { item, position }` 让人和 agent 调用同一个 `moveTo`. 为此 `v-tool` 新增 `params`（`run` 收到整包参数；缺必填 / 越 `enum` / 类型规整都在**权限决策之前**），行数据每行带**序号**（位置类参数照抄，不靠数）。S2b 再把行内动作收进一条模板：40 个动作 → 15 条（30 个行内动作 → 5 条），模型填 `record` 指哪一行 | 纯业务（`v-record` 由 017 提供）+ `moveToIndex` / `provideDragSort` / `useDragSort` + `v-tool` 的 `params` + core `rowRefOf` + agent `modelActions` / `buildProtocol(snapshot)` | 已完成（80 测试 + 2 skipped + 教程） |
| 019 | `cases/019-vue-todo-evidence` | **变更证据（S3）**：018 的业务**逐字节相同**（只换了 localStorage 的 key），框架给每次成功回执加一段 `changed` —— 说清改了哪一行的哪个字段、删了哪几行、总数怎么变、**顺序有没有变**（拖拽场景光比字段会误判成「无变化」）、几十个行内动作里哪些不可用了。什么都没观察到时**如实告警**（并注明「这一页只暴露了 N 条记录 / M 个动作」），而不是假装成功 | 纯业务（018 原样）+ core 的 `diffSnapshots` / `describeDiff` + `createExecutor` 的 `evidence` + agent 的「最近操作」变更行 | 已完成（86 测试 + 2 skipped + 教程） |
| 020 | `cases/020-vue-todo-derived` | **L1 自动派生**：019 的业务**只删掉 5 个 `v-tool`**（其余逐字节相同），加一行 `createPling({ derive: true })`。框架自己认出原生可点元素、按文案推 id 与说明、用 `v-record` 的行 id 拼出 `remove@t4` 这种带行身份的动作，并标 `source: "derived"`（模型清单里带「派生」标签）。危险文案标 danger，确认闸门照样拦；显式 `v-tool` 永远覆盖派生。这一版逼出三条框架修复：祖先声明**不牵连子树**（`<ul v-tool="reorder">` 曾干掉整张列表 12 个按钮）、观察器改用微任务（派生动作不再比指令慢一帧）、折叠说明只替换**各行不一致**的引号片段 | 纯业务（019 减去 5 个 `v-tool`）+ `packages/vue/src/derive.ts` + core/agent 的 `source` 字段与「派生」标签 | 已完成（99 测试 + 2 skipped + 教程） |

| 021 | `cases/021-vue-todo-waitfor` | **期望（S4a）**：020 的业务 + 一层「假后端」（写操作 400ms 延迟，`src/api/backend.ts`）。给三个动作（添加 / 删除 / 保存编辑）写回 `v-tool` 并声明 `expect` —— 框架会**等到事情真的发生**再下结论：成立 → 回执带 `expect` 且变更证据是 `added t7`；不成立 → `EXPECTATION_FAILED`（明说「已经执行」，防止模型重复提交）。对照组是没声明期望的动作：同样成功，但回执只能说「没有观察到变化」—— 这就是 S4 要修的时序误判。写回声明时 **id 与 020 派生出来的完全同名**（`remove@行id`），模型那边无感 | `packages/core` 的 `waitFor` / `Expectation` / 执行流水线第 6.5 步 + `packages/vue` 的 `expect` 选项与「注入 run 会被 await」+ agent 的错误提示与系统规则 | 已完成（104 测试 + 2 skipped + 教程） |
| 023 | `cases/023-vue-order-flow` | **复合动作（S6a）**：022 的订单后台 + **一处**声明（section 上的 `v-tool="[fillNote, deleteOrder]"`）—— 两条流程（8 步 / 6 步）对模型是 **1 个 tool**。要证的：①轮数（同一件事 1 次工具调用 vs 对照 5 轮往返）；②**逐步解析**（`dialog_note` / `dialog_save` 在弹窗打开之前不存在，流程照样跑完）；③**一次业务操作一份账**（只确认一次：档位取步骤最严那档；只取一份 `changed`；「最近操作」一行 + 逐步明细）；④失败如实（`STEP_FAILED`「第 4/8 步失败」+「已经生效」+ 不要从第一步重来）；⑤**真模型**（`.env.local` 配 `VITE_AGENT_*`）一句请求只发 1 次 `fill_note`（opt-in 用例，默认跳过） | `packages/core/src/flow.ts` + `executor.ts` 的 `runFlow` + `@plingjs/vue` 的 `steps` + `@plingjs/agent` 的 `流程: N 步` 标签 / `betweenSteps` / 逐步明细 / 系统提示第 13 条 | 已完成（72 自动 + 1 真模型 + 教程） |
| 024 | `cases/024-vue-order-params` | **参数的语义（S6b-1）**：023 的订单后台 + 两个新字段（状态 / 回款日），业务侧多一条 `update_order` 流程（10 步）。四个参数分别演示：`orderId` 动态选项（当前 42 个订单 + 客户名，删一条立刻变 41）+ 正则；`status` 静态值域；`due` 真实日期（`2026-13-40` 拒绝）；`note` 长度上限。约束进模型可见的 JSON Schema，校验在**权限决策之前**；动态选项 / 边界在每次快照与执行前重新求值（`Binding.resolveParams`）。演示里有「故意传错」任务：执行前拒绝、页面零副作用；真模型一句请求 = 1 次 `update_order`、10/10 步 | `packages/core/src/params.ts` + `types.ts` / `registry.ts` / `executor.ts` 的 `resolveParams` + `@plingjs/vue` 的 `directive.ts` + 案例的 `params.test.ts` / `demo-dock.test.ts` / `real-model.test.ts` | 已完成（86 自动 + 1 真模型 + 教程） |
| 025 | `cases/025-vue-workspace-sequences` | **单元素操作的序列化（S6b-2）+ 流程续跑（S6c-1）**：工单工作台 + 五类复杂控件。hover 是唯一新增原语（`pointerover` / `pointerenter` / `mouseover` / `mouseenter`，作用在声明元素本身，不派发离开）；拖拽 = `select_ticket` → `drop_into_column`（人工拖拽与 agent 共用 `moveTicket`）；上传 = 打开 → 业务注入 `attach_file` → 确认（不伪造 file input）；日期 = 打开 → 年 → 月 → 日 → 确认（2 月边界在流程内部被拒）；图表 = 一条带动态选项的 `select_chart_point` + 打开明细。卡片加 `v-record` 后，流程成功的 `changed` 能指出 `T-1002.column` 变了；真模型一句请求 = 1 次 `move_ticket`、2/2 步。S6c-1：选日执行中失败 → `STEP_FAILED.error.resume` → `pling_resume_flow` 只重试第 4/5 步，前 3 步不重放；`due_day` 声明 `idempotent: true` | `packages/core/src/{types,primitives,flow,executor}.ts` + `packages/agent/src/{loop,prompt}.ts` + `packages/vue/src/{dom,target,directive}.ts` + 案例的 `Workspace.vue` / `test/{sequences,demo-dock,real-model}.test.ts` | 已完成（16 自动 + 1 真模型 + 教程） |
| 026 | `cases/026-vue-regions` | **区域语义（页面结构）**：016 的订单后台 + 容器上的 `v-scope="{ role, label, description }"`。模型不再只拿到扁平动作清单，而是先看到「页面 → 工具栏 / 列表 / 审计区」的区域树；两个都叫「确认」的按钮（工具栏「确认筛选」与弹窗「确认修改」）靠从外到内的区域路径区分。父区域默认按 DOM 自动解析，弹窗（Teleport 到 body）用显式 `parent` 接回；区域顺序 = DOM 顺序；页面结构自动进系统上下文与工具描述 | `@plingjs/core` 的 `RegionRole` / `ScopeInfo`（`role` / `description` / `parent` / `depth` / `active` / `order`）/ `ActionView.scopePath` + `@plingjs/vue` 的 `v-scope` 扩展 + `@plingjs/agent` 的 `renderPageStructure` / 区域路径标签 | 已完成（53 测试 + 教程） |
| 027 | `cases/027-vue-handoff` | **人工接力（S5）**：完整版 Todo + 导出验证码。`export_todos` 是一条 2 步流程（打开面板 → 确认导出），第二步 `export_submit` 声明 `handoff`。agent 打开面板后停下，聊天窗出现「请你接管 / 我已完成 / 取消」；人输入 `7K3P` 并点确认，再点「我已完成」，框架用 `expect` 验收后把回执交还模型。验证码输入框不注册动作（未注册不兜底）；没有接力通道 / 取消 / 超时 / 验收失败全部 fail-closed | `@plingjs/core` 的 `HandoffSpec` / `HandoffGate` / `DEFAULT_HANDOFF_TIMEOUT` + `@plingjs/agent` 的 `HandoffQueue` / `SessionEvent.handoff` / `session.handoff()` + `@plingjs/vue` 的 `v-tool.handoff` 与 `<AgentChat>` 接管条 + `<AgentDock>` 自动接线 | 已完成（56 自动 + 2 真模型默认跳过 + 教程） |
| 028 | `cases/028-vue-feedback` | **表单校验与页面反馈（S9a）**：新建订单表单（客户必填 / 金额 > 0 / 回款日真实且不早于今天）。`v-feedback` 把校验错误变成带 `field` 的结构化反馈；标准 `aria-invalid` + `aria-errormessage` 也会被自动收集；空提交后 `changed` 报「新增 3 条页面反馈」，模型据此改对应输入再提交。框架不猜 CSS class，框架自己的 UI 不收集 | `@plingjs/core` 的 `FeedbackDeclaration` / `FeedbackView` / `declareFeedback` / `FeedbackLimits` / `diffSnapshots.feedback` + `@plingjs/agent` 的 `renderFeedback` 与系统提示第 16 条 + `@plingjs/vue` 的 `v-feedback`、ARIA 自动收集器与 `<AgentPanel>` 反馈段 | 已完成（6 自动 + 1 真模型默认跳过 + 教程） |
| 029 | `cases/029-vue-route-identity` | **页面身份与路由感知（S10a）**：订单列表 `/orders` → 详情 `/orders/:id` → 改状态 → 返回。业务组件原样，只在入口把 router 交给 Pling。快照自动获得 `path` / `title` / `name` / `params`，模型上下文多出「当前位置」段；导航后先确认自己到了哪一页。query 默认完全不暴露（白名单 `queryKeys` 才读）；路由变化即使动作 / 状态没变也进 `changed` | `@plingjs/core` 的 `PageView` / `normalizePage()` / `registry.setPage()` / `diffSnapshots.page` + `@plingjs/agent` 的 `renderPageIdentity()` / `maxPageChars` / 系统提示第 2d 条 + `@plingjs/vue` 的 `createPageTracker()` 与 `createPling({ page })` | 已完成（4 自动 + 1 真模型默认跳过 + 教程） |
| 030 | `cases/030-vue-router-zero-config` | **Vue Router 零配置页面身份**：与 029 同一套业务，入口改回 `createPling()` —— router 只经 `app.use(router)` 注册，Pling 在 `app.mount()` 时自动探测 `$router`。页面身份与显式接入完全一致；`app.use(router)` / `app.use(pling.plugin)` 两种顺序均可；显式 `page.router` 优先；只配 `queryKeys` 时仍自动探测；`page: false` 仍可关闭。框架层补了自动探测与优先级单测，案例层用真实 Vue Router 覆盖端到端 | `@plingjs/vue` 的 `createPageTracker()` 自动探测分支 + `packages/vue/test/page.test.ts` + 案例的 `test/page.test.ts` | 已完成（6 自动 + 1 真模型默认跳过 + 教程） |
| 031 | `cases/031-vue-node-gateway` | **薄 Node 网关（S11 / M3 第一切片）**：浏览器只配 `/api/llm/v1` 与模型名、`apiKey: ""`；Vite 代理到 5192 的 `@plingjs/server` 网关，网关再带服务端密钥访问模型。demo 默认 `demo / 123456`，登录页公开显示账号密码；增加单账号登录、Origin 校验、失败限流与 HttpOnly 会话 Cookie；验证未登录拒绝、登录放行、登出撤销、密钥不泄漏、固定上游 / 模型白名单、请求体与超时限额、审计不含正文、SSE 透传、瞬时故障有界重试与 `retryExhausted` 预算协同 | `packages/server/src/index.ts` 的 `createPlingGateway()` / `toNodeHandler()` + 案例 `src/demo-auth.mjs` / `server.mjs` / `test/auth.test.mjs` / `test/gateway.test.ts` | 已完成（登录鉴权 + 网关与跨页自动测试 + 教程） |
| 032 | `cases/032-vue-coverage` | **交互声明覆盖率诊断（M3）**：扫描当前 Vue 应用挂载范围内的原生与常见 ARIA 控件，区分直接 `v-tool` / L1 派生 / 容器级关联 / 未声明；`AgentPanel` 显示百分比与需核对列表。诊断只读，不把未声明控件注册成 Agent 动作；切换路由后重新扫描只计当前 DOM | `packages/vue/src/coverage.ts` + `PlingElement.inspectCoverage()` + `AgentPanel`；案例用订单路由和故意未声明的按钮 / 输入框演示 | 已完成（适配器覆盖率单测 + 路由案例测试 + 教程） |
| 033 | `cases/033-vue-agent-eval` | **页面 agent 评测集（M3）**：同一套订单任务同时检查动作过程与业务结果；四条用例覆盖跨页改状态、只读详情、改到另一状态、只用页面数据回答。`maxToolErrors: 0` 拦「一路试错碰巧答对」，`verify` 读真实订单状态与路由；报告带失败原因、轮数、耗时 | `packages/agent/src/evaluate.ts` 的 `runEvaluation()` / `formatReport()` + 案例 `src/eval/suite.ts` / `test/eval-suite.test.ts`；真模型用例默认跳过 | 已完成（评测 API 单测 + 4 条页面用例 + 教程） |
| 034 | `cases/034-vue-order-offscreen` | **长列表视口外记录（S12）**：42 行订单表，模型不搜索、不手动滚动，直接调用 `remove_order { record: "SO-1001" }`。快照提供 `recordIds` / `recordIdsTotal` / `offscreenRecordActions`；折叠模板覆盖整类不可见动作；执行器在权限通过后先 `reveal`，等 `settle` 落定，再重新检查可见性与可用性。测试让 42 个删除动作全部不可见，断言模板仍存在、reveal 执行一次、业务行真的被删且全程没有搜索 / 滚动动作 | `@plingjs/core` 的 `Binding.reveal` / `Snapshot.recordIds` / `offscreenRecordActions` / `RecordLimits.maxRecordIds` + `@plingjs/agent` 的 `modelActions()` / `renderRecordIds()` + `@plingjs/vue` 的 `scrollElementIntoView()` | 已完成（core / agent / vue 单测 + 60 条案例测试 + 教程） |
| 035 | `cases/035-vue-presence` | **存在感（S13）**：agent 操作时自动高亮真实目标（和点击 / 填值同一个元素），handoff 期间持续亮着 —— 上传附件那一步直接把「点哪儿」圈出来。业务代码零新增：`v-tool` / `handoff` 原样写，高亮是框架按执行目标画的；`createPling({ presence: false })` 可整体关掉 | `@plingjs/core` 的 `Binding.presence` + `@plingjs/vue` 的 `createPresence`（ring / spotlight / 自定义 render；最短显示 700ms；不挡操作、不进快照） | 已完成（core 5 + vue 5 单测 + 案例 60 条测试 + 教程） |
| 036 | `cases/036-vue-order-sensitive` | **敏感数据（S14）**：订单行的手机号 / 证件号在 `v-record` 里用 `sensitive` 声明 —— 进上下文的都是 `{{p:…}}` 代号；模型把代号原样填进 `call_customer_order` 的 `phone` 参数，执行前一刻才换回真值。页面真值从头到尾没进过提示词；聊天里对用户还原真值（渲染层），历史与请求仍是代号 | `@plingjs/core` 的 `sensitive` / `createTokenVault` / `sanitizeState(..., {vault})` / `Registry.resolveSensitiveArgs` / `redactText` + `@plingjs/agent` 工具回执与用户输入出站脱敏 + `@plingjs/vue` 展示层还原 | 已完成（core 14 + agent 3 + vue 5 单测 + 案例 57 条测试 + 教程） |
| 037 | `cases/037-vue-function-tools` | **函数级工具（S15）**：批量通过待审批、导出当前列表、同步 CRM 三个操作没有对应按钮，各用一段 `useAgentTool` 交给 agent。右栏人工对照按钮调用同一份业务函数；工具复用参数枚举 / 敏感值还原 / 确认 / 审计；`run` 返回值进回执 `data`；组件卸载自动注销 | `@plingjs/core` 的 `Primitive = "call"` / `Binding.run` 返回值与有界序列化 + `@plingjs/vue` 的 `useAgentTool` + `@plingjs/agent` 动作清单「工具」标签 | 已完成（core / agent / vue 单测 + 案例 60 条测试 + 教程） |
| 038 | `cases/038-vue-tool-hooks` | **工具钩子（S16）**：037 的订单后台零业务改动，只在 `main.ts` 接一次 `HookRegistry`。`PreToolUse` 在删除执行前按风控拦截，业务函数不执行；模型收到 `HOOK_BLOCKED`，`blocked` 事件进入「最近操作」。`PostToolUse` 用返回值替换导出回执（补 `audited` / `auditedBy`），模型、事件流与业务审计看到同一份。演示开关可实时启停两条规则；`createPling({ agent: { hooks } })` 自动传给 `<AgentDock />`，组件级 `:hooks` 仍可覆盖 | `@plingjs/agent` 的 `HookRegistry` / `createAgentRuntime({ hooks })` / 循环前后置钩子 + `@plingjs/vue` 的 `createPling({ agent: { hooks } })` / `<AgentDock :hooks>` 接线 | 已完成（agent / vue 单测 + 案例拦截 / 改写 / 应用级传递 / 开关 / 卸载用例 + 教程） |
| 039 | `cases/039-vue-store-state` | **Pinia / Vuex 状态视图**：同一套 Todo 业务、组件、`v-tool`、`v-record`，顶部切换两种 store。Pinia 与 Vuex 各自只在接入处多一行 `useAgentStoreState`，显式挑 `query / filter / counts / allDone / isFiltered`；视图不含 `items` 明细。agent 点筛选后，下一轮 system 消息里的状态同步变化 | `@plingjs/vue` 的 `useAgentStoreState()`：字段白名单、Pinia / Vuex 结构识别、selector 逃生口、接入期字段校验、返回注销函数 | 已完成（vue 单测 + 案例 10 条测试 + 教程 + 文档站） |
| 040 | `cases/040-vue-guided-handoff` | **分步人工引导（S17）**：完整版 Todo + 两处两步接力。附件上传先圈上传按钮、选完文件后圈文件名；导出先圈验证码输入框、再圈确认按钮。聊天窗显示「第 N / M 步」与进度，支持上一步 / 下一步；不写 `steps` 时完全保持 S5 单步行为。验证码框进入只定位目标清单，但不注册成可执行动作。最终仍只在「我已完成」时用 `expect` 验收，取消 / 超时 / 验收失败全部 fail-closed | `@plingjs/core` 的 `HandoffStep` / `GuideTarget` / `declareGuideTarget` / `markGuideTarget` + `@plingjs/agent` 的 `PendingHandoff.step` / `nextStep` / `previousStep` / `moveStep` + Vue / React / Vanilla / Vue2 的定位目标适配器 | 已完成（core / agent / vue 单测 + 案例 60 条测试 + 教程 + 文档站） |
| 022 | `cases/022-vue-order-scroll` | **时序与落定（S4b）**：016 的订单后台 + **一处**声明（表格容器上的 `v-tool="scrollOrders"` = 「滚到第 N 条」，`run` 里就是一行 `scrollTo({ behavior: "smooth" })`，**没有一行「等」**）。平滑滚动是异步的（300–500ms）+ 可见性是同步几何判定 + 循环只等一帧 → 三个不报错的误判：那一行的动作进不了快照（→ `ACTION_NOT_FOUND`）、`isAvailable` 说「不在视口内」、`changed` 说「没观察到变化」。修法在框架侧：`@plingjs/core` 的 `pending.ts`（「还在动」的计数）+ `@plingjs/vue` 的 `scroll.ts`（滚动观察器，页面自己发起的滚动也算）+ `defaultSettle` 升级成「宏任务 → 等页面停下来 → 一帧」。测试是**成对对照** | `packages/core/src/pending.ts` + `packages/vue/src/scroll.ts` + `packages/agent/src/loop.ts` 的 `defaultSettle` + `v-tool` 的 `params`（业务那条滚动动作） | 已完成（59 测试 + 教程） |
| 041 | `cases/041-vue-order-surface` | **外部 Agent 能力面（阶段 2）**：同一份订单 `v-tool` / `v-record` 通过 `@plingjs/surface` 投影给另一个标签页。显式 allowlist 只开放搜索 / 筛选 / 排序 / 审批；同类行内审批折叠成 `approve@order(record)`；未开放的删除、编辑、打电话在 `describe` 中完全不可见。`invoke` 原样走 executor，审批在业务页面由真人确认，拒绝返回 `PERMISSION_DENIED`；非法 record 与未暴露能力在协议层 fail-closed。BroadcastChannel 只留在 demo，协议内核不含传输、身份或 DOM | `@plingjs/surface` 的 `createSurface` / `describe` / `invoke` / allowlist / 行内折叠；`@plingjs/core` 的 `model-actions` / executor 复用；案例的 `protocol.ts` / `transport.ts` / `approval.ts` / 双页构建 | 已完成（surface 11 + 案例 64 测试 + 双入口构建 + 教程） |
| 042 | `cases/042-vue-order-mcp` | **进程外 Agent / MCP（阶段 2）**：041 的 Surface 闭环换成真实的进程外链路 —— 业务页通过仅监听 `127.0.0.1` 的 WebSocket 连本地桥，桥再以 stdio MCP 暴露 `pling_surface_describe` / `pling_surface_invoke` / `pling_surface_approval_status`。外部 Agent 由 Codex / Claude 拉起，只能看到 allowlist 中的搜索 / 筛选 / 排序 / 审批；行内审批仍折叠为 `approve@order(record)`。写操作先返回 `pending_approval` + `reviewUrl`，没有代批准工具；用户在业务页确认后，Agent 才能查 `done`。页面参数以 wire 代号回传，不把 executor 还原后的敏感真值送进桥。附 stdio smoke，可在不装 Agent 时验证真实 MCP 闭环 | `@plingjs/surface` 的 `createSurface` / executor 复用；案例的 `lib/bridge.mjs` / `lib/mcp.mjs` / `mcp-server.mjs` / `ws-transport.ts` / `approval.ts` / `install.ts`；MCP JSON-RPC facade 与 loopback 安全边界 | 已完成（案例 75 测试通过 + 2 跳过、MCP smoke、单入口构建、教程）；生产身份 / 签名审批凭据 / 多页面仍未做 |
| 043 | `cases/043-vue-order-approval` | **可验证一次性审批回执（阶段 2）**：042 的页面确认升级为用户会话 + 后端 receipt。用户回业务页点“允许本次”后，页面带 HttpOnly Cookie 调用 `/approval/grant`，拿到 Agent 看不到的 opaque token，再立即 `/approval/consume`；后端只存 token hash，逐字段绑定 `requestId / capability / record / argsHash / userId / agentId / sessionId / expiresAt`，一次消费、过期、重放与绑定不一致全部 fail-closed。MCP 仍只有 describe / invoke / status，Agent 无代批准工具；页面拒绝不请求后端。附真实 stdio MCP + grant/consume smoke | `@plingjs/surface` 的 `SurfaceApprovalBinding` / `SurfaceApprovalChallenge` 类型；案例的 `lib/approval-store.mjs` / `lib/approval-server.mjs` / `approval-server.mjs` / `demo/surface/approval-receipt.ts` / `approval.ts` / `install.ts` / `bridge.mjs` | 已完成（案例 93 测试通过 + 2 跳过、receipt smoke、构建与教程）；生产身份 / 后端签发 challenge / 原子业务事务仍未做 |
| 044 | `cases/044-vue-order-approval-issued` | **后端签发的一次性审批回执（阶段 2）**：043 的页面自造 challenge 升级为后端签发。页面只提交 `requestId / capability / record / argsHash / agentId / sessionId / expiresAt` 草稿；`POST /approval/challenge` 生成 challengeId / challengeToken、用当前用户会话覆盖 userId、限制 TTL 并在服务端保存完整绑定。用户允许后只凭 challengeId + challengeToken `grant`，回执绑定完全来自服务端；`consume` 只接受 token + challengeId，校验用户、关联、过期与重放。页面只展示 challengeId，challengeToken / receipt token 均不进入 Surface、桥、MCP、聊天或 UI。MCP 仍只有 describe / invoke / status | 案例的 `lib/approval-store.mjs` / `lib/approval-server.mjs` / `demo/surface/approval-receipt.ts` / `approval.ts` / `ExternalApprovalPanel.vue` / `install.ts`；协议仍复用 `@plingjs/surface` 的 `SurfaceApprovalBinding` / `SurfaceApprovalChallenge` 类型 | 已完成（案例 99 测试通过 + 2 跳过、后端签发 challenge 的 store / HTTP / client 集成测试、MCP smoke、构建与教程）；真实业务授权 / 原子事务 / 身份与审计仍未做 |
| 045 | `cases/045-vue-trust-tiers` | **零后端的信任分层**：同一份 Todo 业务展示 `none` / `ask` / `ask-always` 三档。入口设置 `defaultApproval: kind`，低风险动作用 `confirm: false` 精准放行；批量动作 `confirm: true` 问一次；删除 / 清空 / 重置用 `danger` 每次必问。页面不依赖 surface / server / 审批后端；044 保持独立，作为外部 Agent 的可选高保证档。附实时 registry 图例、脚本模型与三档回归测试 | `@plingjs/core` 的 `resolveApproval`；`@plingjs/vue` 的 `createPling({ agent: { config: { defaultApproval } } })` / `v-tool` `confirm`；案例 `demo/TrustLegend.vue` / `demo/scripted-llm.ts` | 已完成（55 测试通过 + 2 真模型默认跳过、typecheck）；不含后端验证、XSS 防护或持久审计 |
| 046 | `cases/046-vue-order-surface-benchmark` | **Surface 0.1 单站点基准**：复用真实 MCP 链路与三档确认，冻结 42 条确定性订单、24 条任务、12 条核心、6 条人工体验子集，以及 screening / confirmatory / safety replay 计划与结果口径。基准夹具对两个 arm 暴露同一组能力；效率运行用确定性审批 oracle，不绕过 executor | `docs/BENCH-01.md`；`@plingjs/surface` / `@plingjs/vue` / `@plingjs/core`；案例 `docs/REPORT-SCREENING.md` / `docs/REPORT-CONFIRMATORY.md` / `benchmark/fixture.ts` / `tasks.ts` / `harness/` | **全部阶段完成**：120 条 confirmatory + 80 条 safety replay；两臂 core 均 60/60，安全 replay 均 40/40；Surface 成功中位 3 步 / 11,462.5 token，DOM 7 步 / 22,543 token；steps 比 `0.4286`、tokens 比 `0.5085`；12/12 任务步数不高于基线；安全硬指标与 false success 全 0。G1 / G2 在该 fixture、模型别名与工具条件下通过，不能外推为跨站点标准 |
| 047 | `cases/047-vue-onboarding-wizard` | **第二基准夹具：分步供应商入驻向导**。三步条件渲染、异步行业选项、自定义下拉、文件上传、审批链排序、审核弹窗、提交 / 撤回确认与手机号 token 化；同一份声明同时服务页面内 Agent 和外部 Surface/MCP Agent | `docs/BENCH-02.md`；`@plingjs/core` / `@plingjs/agent` / `@plingjs/surface` / `@plingjs/vue`；案例 `docs/TUTORIAL.md` / `benchmark/tasks.ts` / `benchmark/harness/` | **确定性 13/13 × 2 arm + 真模型 DeepSeek 13×2 / 13×3 + Qwen 13×3**：DeepSeek 39/39 与 38/39，Qwen 两臂 32/39；Qwen 失败已归因为 7 次网关 504、5 次 DOM maxTurns、1 次空回答、1 次业务断言。跨模型复现了 Surface steps 更低，但未复现普遍 token 优势；不作统计显著性 / 跨站点泛化结论 |
| 048 | `cases/048-vue-migration-checklist` | **存量 Vue 迁移主路径**：纯 Vue 客服工单页（本地 state、零 store），只增加插件入口、`<AgentDock>` 与搜索 / 筛选 / 逐行关闭的 `v-tool`；故意保留未声明的“导出全部工单”按钮，验证 Agent 看不到、诊断只报告、人工点击仍正常 | `createPling()` / `v-tool` / `v-record` / `<AgentDock>` / `inspectCoverage()`；测试用 `createExecutor` 与脚本模型验证动作执行和连续任务 | 已完成（6 项测试 + 构建 + 案例教程 + `website/vue/migrating-an-existing-vue-app.md`） |
| 049 | `cases/049-vue-delegation-credentials` | **委托凭证生命周期参考（M3 第三切片）**：在 048 工单页旁增加只供真人操作的凭证控制台。后端签发 `plg_dlg_…` opaque token，只保存 SHA-256 哈希并绑定 user / agent / session / scope / expiry；introspect 只返回安全视图，页面映射成 `SurfaceSession` 后才交给 Surface。refresh 换 token 但保持 sessionId，旧 token 立即失效；撤销 / 过期 / 跨用户 / scope 越权全部 fail-closed。token 不进入 Surface 请求、响应、审计或 DOM | `@plingjs/surface` 的 `SurfaceSession` / `createSurface`；案例 `lib/delegation-store.mjs` / `lib/delegation-server.mjs` / `demo/delegation/client.ts` / `DelegationConsole.vue`；HTTP + 存储 + 客户端 + Surface 联调测试 | 已完成（20 项测试、typecheck、生产构建、案例教程；真实身份 / 持久化 / 撤销广播仍待做） |
| 050 | `cases/050-vue-delegation-revocation` | **委托凭证撤销广播（M3 第三切片·失效传播）**：在 049 上增加按用户隔离的 SSE。`revoke` / `refresh` 发布只含关联 id、原因与时间的 `credential_revoked`；当前页收到自己的凭证事件后立即把 `SurfaceSession` 标成 revoked。事件流暂停 / 断线时，每次 `describe` / `invoke` 前仍由 introspect 兜底。浏览器侧对事件做白名单规整，token / 哈希 / 业务参数不进入事件、Surface、审计或 DOM | 案例 `lib/delegation-events.mjs` / `lib/delegation-server.mjs` / `demo/delegation/client.ts` / `DelegationConsole.vue`；SSE + 事件总线 + 浏览器客户端 + Surface 联调测试 | 已完成（25 项测试、typecheck、案例教程；多副本 Pub/Sub、持久化与事件断点续传待做） |
| 051 | `cases/051-vue-delegation-multi-instance` | **委托凭证多实例方案（M3 生产化参考）**：两个独立 Node 进程共享 `.data` 凭证与事件状态。文件 store 用锁 + 原子 rename 保存 token 哈希 / scope / expiry / revokedAt；共享 secret 的签名 Cookie 让 A 建立的会话被 B 识别；追加事件日志让 A 撤销后 B 的 SSE 收到事件；每次调用前仍 introspect 兜底。页面可切换 API 实例并直接验证 A 签发、B 调用、A 撤销、B fail-closed。实现留在 case，不进入核心框架 | 案例 `lib/delegation-store.mjs` / `lib/delegation-events.mjs` / `lib/session-cookie.mjs` / `lib/delegation-server.mjs` / `src/components/DelegationConsole.vue`；跨进程存储、SSE、共享会话与双实例测试 | 已完成（35 项测试、typecheck、生产构建、双进程浏览器验证、案例教程；生产仍需 DB / Redis / SSO 与审计落库） |
| 052 | `cases/052-vue-delegation-package` | **委托凭证集成包（M3 包化）**：把 051 的稳定协议提炼到 `@plingjs/delegation`。页面直接使用包的客户端、`SurfaceSession` 映射与 web handler；案例只保留文件 store、文件事件日志和签名 Cookie 三个企业适配器。两个 Node 实例仍验证 A 签发 / B 调用 / A 撤销 / B fail-closed，且文件 store 通过 `@plingjs/delegation/testing` 的生命周期一致性检查 | `packages/delegation`；案例 `lib/delegation-server.mjs` 的 Node→Web 适配 / `lib/delegation-store.mjs` / `lib/delegation-events.mjs` / `lib/session-cookie.mjs`；`test/multi-instance.test.mjs` / `test/conformance.test.mjs` | 已完成（包 20 项测试 + 案例 36 项测试、typecheck、生产构建、双实例 HTTP/SSE 联调、包发布冒烟与教程；生产仍需 DB / Redis / SSO） |
| 053 | `cases/053-node-delegation-production-ports` | **生产适配器参考（M3.3）**：把 `docs/PRODUCTION-01.md` 落成 Node 参考实现。Postgres store 只存 token 哈希，refresh / revoke 与 outbox 同事务；outbox 总线按实例游标分发给 SSE；Redis 提供固定窗口限流与 `SET NX PX` 防重放。PGlite 默认执行真实 Postgres SQL，真实 `pg` / `ioredis` 测试用环境变量开启；两副本共享预算 / 重放窗口与事务回滚都有测试 | 案例 `lib/postgres-client.ts` / `postgres-store.ts` / `postgres-event-bus.ts` / `redis-guards.ts`；`test/postgres-*.test.ts` / `test/redis-guards.test.ts` / `test/integration.postgres-redis.test.mjs`；`compose.yaml` 提供 Postgres + Redis | 已完成（12 项默认测试、3 项真实基础设施测试默认 skip、typecheck；SSO / 审计落库 / 生产消息系统仍由企业实现） |
| 054 | `cases/054-node-surface-audit-log` | **Surface 审计落库（M3.4）**：在 053 的生产端口基线上增加 `surface_audit` 适配器。`onAudit` 事件参数化写入 Postgres，只存身份 / 能力 / 记录 / 结果 / 耗时，不存 input、正文、token 或敏感值；单实例串行队列、`flush()` 与失败告警出口保证审计可观测，同时不改变业务结果。PGlite 覆盖字段映射、索引查询、敏感值不出库、写入失败与顺序 | 案例 `lib/postgres-audit-sink.ts`、`test/postgres-audit-sink.test.ts`；框架 `packages/surface/src/surface.ts` 的 `onAuditError`；`docs/production/postgres-schema.sql` 的 `surface_audit` | 已完成（16 项默认测试通过、3 项真实基础设施测试 skip、typecheck；保留策略 / 分区 / 告警系统仍由企业实现） |
| 055 | `cases/055-node-approval-audit-link` | **审批与审计关联（M3.5）**：在 054 基线上，宿主执行器按 `requestId + capability + record + user + agent + session` 找回已消费的审批 challenge，通过 `SurfaceExecutionResult.approval.id` 交给 Surface；Surface 将公开的 `approvalId` 写入 `surface_audit.approval_id`，并在返回 Agent 前剥离。关联失败不改写业务结果，审计仍以 `approval_id = null` 落库并上报 `onError`；不记录 challengeToken、receipt token 或 hash | 案例 `lib/postgres-approval-link.ts`、`lib/postgres-audit-sink.ts`、`test/approval-audit-link.test.ts`；框架 `packages/surface/src/types.ts` / `surface.ts` 的执行上下文、结果证据与审计字段；`docs/production/postgres-schema.sql` 的 `approval_id` 索引 | 已完成（19 项默认测试通过、3 项真实基础设施测试 skip、typecheck；真实审批服务、告警与复核流程仍由企业实现） |
| 056 | `cases/056-react-todo-basic` | **React 适配器（M4.1 / M4.2）**：普通 React + `useState` 的 Todo，业务逻辑不改，只加 `usePlingTool` ref；每行 `usePlingRecord`、容器 `usePlingScope`；右侧动作检查器验证动作契约，右下角 `<AgentDock>` 验证真模型连续操作、确认与「最近操作」。覆盖受控输入、卸载注销、未声明不兜底、记录实时字段、区域树、只读状态视图、视口裁剪 / 遮挡判定、存在感 / handoff、StrictMode 重复提交与 React / Vue 契约一致性 | `@plingjs/react`（`createPling` / `PlingProvider` / `usePlingTool` / `useAgentTool` / `usePlingRecord` / `usePlingScope` / `usePlingState` / `exposePlingState` / `AgentDock` / `AgentChat`）+ `@plingjs/dom` 共享原语 + `@plingjs/core` executor / 记录归一化 + `@plingjs/agent` 会话层；**不含**自动派生 | 已完成（适配器 30 项测试 + 案例 7 项测试、真模型 demo、typecheck、生产构建、教程；等待完整回归与发布冒烟） |
| 057 | `cases/057-react-todo-derived` | **React L1 自动派生（M4.2）**：056 的普通 React Todo，只保留输入框的 `usePlingTool`；新增、完成 / 取消、删除、清除全部由 DOM 派生。派生器已下沉到 `@plingjs/dom`，Vue 与 React 共用候选选择、文案铸 id、行身份、危险词表、显式声明让路与 MutationObserver 合批。测试台整块 `data-pling-ignore`，真模型 demo 演示「操作界面」而不是调用业务函数 | `@plingjs/dom` 的 `derive` + `@plingjs/react` 的 `createPling({ derive })` / `pling.derived()` + `usePlingTool` / `usePlingRecord` + 057 的 React Todo；不含新的 Vue 实现 | 已完成（React 适配器 35 项测试、057 案例 9 项测试、typecheck、生产构建、教程） |
| 058 | `cases/058-vanilla-todo-basic` | **原生 JS 适配器（M4.3）**：普通 DOM + 本地数组的 Todo，入口只在元素挂载后调用 `pling.tool` / `record` / `scope` / `state`；输入框 `fill`、行内切换 / 删除、清除已完成、区域探索与只读状态全部进入同一份快照；右下角 `pling.dock()` 提供对话 / 最近操作 / 确认 / 人工接力 / 限额，模型可连续填表并提交；右侧测试台仍用 `createExecutor` 验证真实 DOM 变化与「未注册不兜底」 | `@plingjs/vanilla` + `@plingjs/agent` + `@plingjs/core` executor；共享 `@plingjs/dom` 的执行 / 可见性 / 派生语义 | 已完成（vanilla 适配器 16 项测试、058 案例 8 项测试、typecheck、生产构建、教程；含脚本模型连续操作） |
| 059 | `cases/059-cross-adapter-contract` | **跨适配器一致性契约（M4.4）**：同一份 Todo 业务分别挂到 Vue / React / Vanilla，用同一个 `createExecutor()` 比较动作与记录投影、动态新增 / 删除 / 勾选、同名记录 id、未知动作 / 不可用 / 参数错误 / 危险确认，以及卸载清理；再用三端真实问答入口 + 受控 LLM 验证流式增量、final 收口、取消保留半句与动作流水不重复 | `@plingjs/core` + `@plingjs/dom` + `@plingjs/agent` 的共享契约；`@plingjs/vue` / `@plingjs/react` / `@plingjs/vanilla` 仅提供薄挂载；案例内 `createControlledLlm()` 是测试工具，不是发布 API | 已完成（2 个测试文件 / 6 项测试、typecheck；覆盖 jsdom 内的三端契约；Shadow DOM / iframe 见 065 / 066） |
| 060 | `cases/060-mixed-framework-page` | **混合框架页面（M4.5）**：同一文档内同时挂载 Vue 待办、React 审批与原生 JS 通知，三个适配器通过 `createPlingPage()` + `shared` 共用一份 registry / scopes；一个 `dock()` 可连续操作三个岛；单岛卸载只清理自己的声明，跨岛动作 id 冲突 fail-closed。共享的是页面运行时，不合并三套框架的生命周期 | `@plingjs/dom` 的 `createPlingPage` / `PlingPage`；`@plingjs/vue` / `@plingjs/react` / `@plingjs/vanilla` 的 `shared` 选项与共享生命周期；案例的混合挂载与实时快照检查器 | 已完成（dom 2 项测试、060 案例 5 项集成测试、typecheck、生产构建、教程；自动 id 命名空间见 061，跨 document 见 065 / 066） |
| 061 | `cases/061-mixed-framework-namespaces` | **动作 id 自动命名空间（M4.6）**：三个岛都在业务代码里复用局部 `draft` / `submit`，各自在 `createPling()` 里配置 `namespace: "vue" / "react" / "vanilla"`，框架自动落成 `vue/draft`、`react/submit` 等完整 id；页面仍只有一份 registry 与一个问答入口，复合动作的步骤在注册时固化到所属岛 | `@plingjs/dom` 的 `createActionNamespace`；`@plingjs/vue` / `@plingjs/react` / `@plingjs/vanilla` 的 `namespace` 选项；案例的同名动作复用、跨岛连续操作与复合动作回归 | 已完成（dom 命名空间 4 项测试、061 案例 4 项集成测试、三适配器 typecheck、案例 typecheck；记录 / 区域 / 状态 key 的扩展见 063） |
| 062 | `cases/062-mpa-continuity` | **MPA 整页导航连续性（M4.7）**：列表页点「查看详情」真实整页导航到详情页，两个 document 之间接上同一个目标、最近对话与事件。`continuity` 用同标签页 `sessionStorage` 保存有界检查点；恢复后系统提示按新页面重建，不恢复 DOM / 审批 / 人工接力 / 敏感真值；导航截断的 tool call 补「结果未知」；恢复策略 `ask`（默认）/ `auto` / `off`，自动续跑只消费一次且仍走确认闸门；`returnOnDone` 默认关闭，开启后记录 `startPage` 并在恢复任务产生 `final` 时同源返回一次 | `@plingjs/agent` 的 `continuity.ts` / `session.ts` / `history.ts`；原生 / Vue / React 三端浮窗的恢复卡片、auto 入口、完成后返回与导航注入；案例 062 的两个真实 document、业务 sessionStorage 与脚本模型测试 | 已完成（agent 19 项连续性测试、062 案例 6 项集成测试、vanilla 20 / Vue 207 / React 38 项测试、typecheck、真实浏览器手工验证；跨标签页共享与跨设备恢复待后续） |
| 063 | `cases/063-mixed-framework-key-namespaces` | **记录 / 区域 / 状态 key 命名空间（M4.8）**：三个岛都写局部 `inbox` 区域、`item-1` 记录与 `summary` 状态，同一个适配器级 `namespace` 把它们分别落成 `vue/inbox`、`react/item-1`、`vanilla/summary`；行内动作的 action 头与 record 引用分别补全，DOM 标记、区域父链、探索动作与 L1 派生 id 使用同一份完整身份 | `@plingjs/dom` 的 `createActionNamespace` / `getRegistryNamespace`；`@plingjs/vue` / `@plingjs/react` / `@plingjs/vanilla` 的 `namespace` 选项与 DOM 标记；案例的三岛同名记录 / 区域 / 状态与一个 dock 连续操作 | 已完成（dom 命名空间 7 项测试、063 案例 4 项集成测试、三适配器 typecheck、案例 typecheck；反馈 / 指引目标见 064，跨 document 见 065 / 066） |
| 064 | `cases/064-vue-feedback-guide-namespaces` | **反馈 / 指引目标命名空间（M4.9）**：两个 Vue 岛复用局部 `required` 反馈、`focus` 指引目标与 `submit` 动作，分别落成 `left/*` / `right/*`；反馈 scope 同步补全，`handoff.steps[].highlight` 在绑定时固化，最后一个共享执行器不会圈错岛；core 去重按 scope 隔离并让显式 `v-feedback` 优先于 ARIA 自动收集 | `@plingjs/dom` 的 `RegistryNamespace.feedback / guide` 与 registry 代理；`@plingjs/core` 的反馈去重 / 来源优先级；`@plingjs/vue` 的 `v-feedback` / `v-guide-target`；案例两个 Vue 岛、共享 handoff 执行与指引目标检查器 | 已完成（dom 16 项 / core 186 项 / Vue 209 项测试、064 案例 4 项集成测试、案例 typecheck 与生产构建；跨 document 见 065 / 066，跨标签页待后续） |
| 065 | `cases/065-vue-shadow-dom-projection` | **open Shadow DOM 页面投影（M4.10）**：宿主在主文档声明区域，shadow root 里挂独立 Vue app；两个适配器通过 `createPlingPage()` 共享 registry，`namespace: "page" / "shadow"` 区分同名动作。框架用组合树补上祖先、包含、查询顺序与命中测试，shadow 内动作继承宿主区域，反馈与指引目标不串岛 | `@plingjs/dom` 的 `closestComposed` / `containsComposed` / `queryAllComposed` / `elementFromPointComposed` 与 `PlingPage`；`@plingjs/vue` 的 `shared` / `namespace` / `v-scope` / `v-tool` / `v-feedback` / `v-guide-target`；案例两个 Vue app 与实时检查器 | 已完成（dom 组合树 / 投影测试、065 案例 4 项集成测试、Vue / React / Vanilla typecheck、案例 typecheck 与生产构建；closed shadow root 不穿透） |
| 066 | `cases/066-vue-iframe-projection` | **同源 iframe 页面投影（M4.10）**：父页面 `createPlingPage()` 后显式 `sharePlingPageWithFrame()`，子页面 `waitForPlingPageFromParent()` 后以 `namespace: "frame"` 挂载；父执行器直接填写 / 提交 iframe 内动作，可见性、遮挡、滚动与存在感使用投影坐标。页面身份先写者拥有，子页面不覆盖顶层身份 | `@plingjs/dom` 的 `sharePlingPageWithFrame` / `waitForPlingPageFromParent` / `frameViewportBox` / `projectRectToDocument` / `pointInFrame` / `frameChainOf` / `topDocumentOf`；`@plingjs/vue` 的适配器与 `v-scope` / `v-tool`；案例父子两个 document 与检查器 | 已完成（dom iframe 投影测试、066 案例 4 项集成测试、案例 typecheck 与生产构建；跨域 iframe 不合并、旋转 / 3D transform 不覆盖） |
| 067 | `cases/067-cross-tab-continuity` | **跨标签页任务驻留（M4.11）**：同一个 Todo 开两个标签页，A 发起任务后 B 能从「任务」区发现并只读跟随，再显式接管；检查点写回用 `compareAndSwap(expectedRevision)`，租约每 TTL/3 续期，旧 owner 收到 `lease` 变化后立即 abort、清确认 / 接力队列、停止写检查点并补 `notice`。已完成任务可只读跟随，也可直接开新任务 | `@plingjs/agent` 的 `residency.ts`（`ContinuityAuthority` / 内存与浏览器实现）与 `session.ts`（共享任务 / 跟随 / 接管 / 失权）；`@plingjs/vanilla` 浮窗「任务」页签、角色提示与失权状态；案例只用普通 Todo DOM 与本地数组 | 已完成（agent 269 项测试、案例 9 项测试、typecheck、真实 Edge 双标签页验证；跨设备 / 自动接管未做；fork 见 068） |
| 068 | `cases/068-cross-tab-fork` | **跨标签页任务分叉（fork）**：B 只读跟随 A 后直接输入新目标，框架创建新 `sessionId` / 新租约并复制有界历史；A 的 owner、revision、租约与目标完全不变。任务行提供「分叉」按钮；显式 `fork(sourceId, { goal? })` 与 follower 自动 fork 走同一路径。分叉只复制任务检查点，不恢复 DOM、动作引用、审批或人工接力 | `@plingjs/agent` 的 `ContinuityController.fork()` 与 session 自动 fork；`@plingjs/vanilla` 任务区分叉按钮、follower 输入提示与事件刷新；案例 068 的双标签页集成测试 | 已完成（agent 跨标签页 6 项测试、068 案例 10 项测试、typecheck；真实浏览器手工验证待补） |
| 069 | `cases/069-cross-device-continuity` | **跨设备任务连续性（M4.12 最小切片）**：`scope: "remote"` + 注入 `ContinuityAuthority`，检查点与租约由服务端裁决；浏览器 HTTP client 支持 Cookie / JWT、错误映射、SSE；Web handler 从认证会话取 `userId`，提供 list/read/create/claim/renew/release/CAS/remove 与 SSE。B 接管后 A 通过 SSE 立即失权并停止 | 正式包 `@plingjs/continuity-http`：浏览器 authority / Web `Request → Response` handler / `ContinuityBackend` port / `testing` 内存后端；`@plingjs/agent` 的 `scope: "remote"` 与共享会话逻辑；`@plingjs/vanilla` 任务区复用；案例只保留 Todo、demo 身份、`server.mjs` / `scripts/dev.mjs` | 已完成新包 15 项测试 + 案例 11 项集成测试、typecheck、构建、边界检查；生产需宿主实现 SSO + Postgres 事务；真实双设备手工回归待补 |
| 070 | `cases/070-node-continuity-postgres` | **Postgres 连续性后端参考（M4.12 生产适配器）**：同一套 `ContinuityBackend` 契约接入真实 Postgres SQL；`claim / renew / release / CAS / remove` 事务内 `SELECT ... FOR UPDATE`，create 用 upsert 过期条件解决并发同名创建；两个实例共享同一数据库验证不是进程内 Map；`onChange` 只发元数据；后端一致性套件同时覆盖内存与 Postgres 实现 | 案例 `lib/sql.ts` / `schema.ts` / `postgres-backend.ts`；`test/postgres-backend.test.ts` 的并发、跨实例、stale CAS、事件脱敏与 release 重认领；正式包 `@plingjs/continuity-http/testing` 的 `run/assertContinuityBackendConformance` | 已完成（7 项 PGlite 真实 SQL 测试、typecheck；PGlite 不替代真实 Postgres 多副本压测；设备配对 / 跨设备审批 / SSO 未做） |
| 071 | `cases/071-vue-english-ui` | **English-first UI（E1）**：默认英文；运行时中英切换不重挂载；`light / dark / auto`；品牌 token 覆盖 CSS 变量；`classNames` 只做样式挂钩。业务文案保持应用自有，不随框架语言变化 | `@plingjs/ui`（message catalog / locale resolution / theme tokens）+ `@plingjs/vue` 的 `createPling({ ui })` 与 `pling.ui.setLocale / setTheme` | 已完成（4 项 UI 集成测试 + typecheck；React / Vanilla 的三端契约见 074） |
| 072 | `cases/072-vue-inline-smart-actions` | **内联会话 + 多智能动作入口**：业务工作台在页面列内嵌 `<AgentInline>`；多个 `v-task` / `pling.ask()` 入口共享同一 runtime、历史、确认与最近操作；任务入口不进工具快照；无会话时显式失败 | `@plingjs/vue` 的 `AgentInline`、`v-task` 指令、`pling.ask()` 与页面级 task router；`AgentDock` 收敛为 launcher + 定位外壳 | 已完成（3 项案例测试 + 4 项框架 task 测试 + typecheck） |
| 073 | `cases/073-vue-agent-sidebar` | **共享侧边栏 + 多智能动作入口**：`<AgentDock layout="sidebar" side="left \| right">` 复用同一个 `AgentInline` runtime；收起保留历史与边缘入口；不自动挤压页面；≤720px 退化为浮层；CSS 变量调宽 | `@plingjs/vue` 的 `AgentDock` 布局外壳、`v-task` / `pling.ask()` task router | 已完成（5 项框架布局测试 + 3 项案例测试 + typecheck；push / 运行中排队策略待后续） |
| 074 | `cases/074-cross-adapter-ui-theme` | **跨适配器 UI 契约（E2）**：Vue / React / Vanilla 默认英文；运行时 `setLocale` / `setTheme` 原地更新；同一组 message key、`--pling-*` token 与四个 `classNames` 槽位；自定义目录与英文回退一致 | `@plingjs/ui` 的共享 controller；三个适配器的 `createPling({ ui })`；案例只做薄挂载与 DOM 断言，不复制执行逻辑 | 已完成（3 项三端契约测试 + typecheck） |
| 075 | `cases/075-vue-debug-inspector` | **聊天内只读诊断检查器**：复用当前会话 runtime；展示运行状态、页面投影、真实模型请求消息 / tools、响应和请求时页面快照；默认关闭、有界内存、清空同步；调用摘要全保留，但只挂载当前展开项的完整内容 | `@plingjs/agent` 的 `AgentRuntime.trace` / `createAgentTrace`；`@plingjs/vue` 的 `<AgentDock debug>`、`<AgentInline :debug>` 与运行界面内嵌 `AgentDebug`；不创建第二个 runtime、不提供执行入口 | 已完成（4 项 agent trace 测试 + 6 项框架 UI 测试 + 5 项案例测试 + typecheck） |
| 076 | `cases/076-vue-model-settings` | **可选模型设置入口**：默认 `off`；`readonly` 只展示应用托管连接；`byok`（Bring Your Own Key）允许用户填写 OpenAI 兼容端点、模型与密钥；保存后取消旧会话并重建新 runtime；密钥默认只在内存，显式 `persist: "session"` 才进 sessionStorage；运行界面内联模型设置、执行记录与诊断，不互相替换 | `@plingjs/vue` 的 `modelSettings`（`AgentDock` / `AgentInline` / `createPling`）、`AgentModelSettings`、运行界面单容器布局、纯函数式配置解析与存储边界；`useAgentState` 只读状态 | 已完成（7 项模型设置测试 + 6 项诊断 UI 测试 + 7 项案例测试 + typecheck） |
| 077 | `cases/077-vue-todo-surface-auth` | **真实登录 + Surface 外部 Agent 闭环**：Todo 应用自带注册 / 登录 / HttpOnly 会话 / 用户隔离；BFF 用仅服务端持有的 admin token 创建短时页面会话，页面再生成一次性配对码；外部 Agent 经 MCP 只能看到 `TODO_SURFACE_SCOPES` 允许的能力（默认 `add_task`、`toggle@`、`delete@`、`clear_completed`），删除与清理回到业务页由真人审批，Agent 无代批准工具 | `@plingjs/surface` 的 `describe` / `invoke` / 审批等待与 scope 收缩；案例的 BFF `server/app.mjs` / `surface.mjs`、页面 WebSocket bridge、配对与审批面板；部署边界见 `services/surface-gateway` 与 `deploy/` | 已完成（全仓测试、typecheck、发布包、生产静态产物、amd64 runtime 镜像、远程容器健康检查与注册/会话/Surface 页面会话验证；公网 Nginx 与证书等待 ICP 备案后启用） |
| 078 | `cases/078-vue2-todo-basic` | **Vue 2.7 真实适配器**：普通 Options API 页面，用 `v-tool` / `v-scope` / `v-record` 声明动作、区域与记录；只读状态通过 `useAgentState` 接入；问答入口复用共享 DOM dock。业务逻辑不依赖 Pling | `@plingjs/vue2` 的插件安装、指令、`useAgentState` / `useAgentStoreState` 与 `pling.dock()`；执行层复用 `@plingjs/vanilla` → `@plingjs/dom` → `@plingjs/core` | 已完成（适配器 3 项测试 + 案例 4 项测试 + typecheck） |
| 079 | `cases/079-vue-bingcao-admin` | **冰草瑜伽商家后台接入评估**：课程、简化排课、老师、学员和会员卡模拟；原始版与 Pling 版共用 Vue 页面和 `setTimeout` + `localStorage` 模拟服务 | `@plingjs/vue` 的 `useAgentTool` / `useAgentState` / `pling.task.goal()`；姓名与手机号末四位 lookup、重名消歧、确认闸门、老师档期冲突检查 | 简化模型已验证；真实产品浏览器复核发现课程默认规则、私教可约时间、会员卡和路由流程差异，详见案例 `docs/REAL-PRODUCT-REVIEW.md`；真实任务完成率待评测 |
| 080 | `cases/080-vue-bingcao-admin-baseline` | **冰草商家后台普通业务基线**：不含 Pling 的 Vue 3 管理后台；课程默认规则、团课冲突检查、教师私教资格与可约时间、学员消歧、卡片模板 / 发放 / 延期激活、私教预约 | 本地 `setTimeout` + `localStorage` 业务服务；页面通过普通表单和列表完成业务，没有 Agent 声明或框架依赖 | 业务基线已实现并覆盖主要模拟规则；储值消费、拖拽周课表、学员详情路由、签到扣次等仍未实现；接入差异与限制见 081 |
| 081 | `cases/081-vue-bingcao-admin-pling` | **冰草商家后台 Pling 接入评测**：从 080 复制；同一业务 API 上增加五类任务、13 个业务动作、自然语言补问、同名消歧、确认与页面导航 | `@plingjs/vue` 的任务 goal、只读状态、函数级动作、动态候选与确认闸门；所有写操作复用原模拟业务服务 | 创建课程、学员/会员卡查询、团课排期、私教预约及新建模板后发卡已做模型对话验证；21 项案例测试、类型检查和构建通过；业务 mock API 与 080 保持一致；440 行集成声明和剩余限制见案例评测 |
| 082 | `cases/082-vue-bingcao-admin-pling-workflows` | **冰草后台可见业务流程**：沿用 081 的 Pling 动作与模拟 API；课程列表、详情、创建、编辑分开，其他新增操作从列表打开弹窗；学员卡片只读查询不强制切页；重复排课按门店时区预览并原子写入；新增老师入口可由 `pling_locate` 定位 | 页面结果路由：创建 / 编辑后打开课程详情；列表写入刷新对应记录；激活会员卡后打开学员卡片信息；批量排课一次显示全部课时 | 类型检查、构建及案例测试见 `cases/082-vue-bingcao-admin-pling-workflows`；Agent 操作后的可见反馈与人机流程见案例 `docs/INTEGRATION-REVIEW.md` |

> 014 量的是**应用侧还得写多少**：`main.ts` 2 行 + 页面里 1 个标签；013 的
> `src/agent/session.ts` 与 `agent.config.ts`（合计 ~280 行）都进了框架。
> 悬浮入口回到 012 的形态（右下角按钮 + 抽屉），但接线一行都不用写。

> 013 量的是**接入成本**：业务逻辑 0 行改动，4 个组件 +129 行（全是模板属性），
> 接线 2 个文件；17 处声明 → 39 个动作。它同时逼出一个框架修复：
> **同一轮里「前一步动作带出来的动作」，后一步也调用得到**（见 `packages/agent/test/loop.test.ts`）。

> 012 的定位和其他案例不同：它不是「证明框架能干什么」，而是**对照组** ——
> 先有一个正常、完整、开发者愿意维护的 Vue 应用，再去讨论「接入要加什么、API 该长什么样」。
>
> 现在它同时是**接入成本的对照组**：业务 7 个组件一行没改，接进来的是新的 3 个文件
> （`agent.config.ts` / `src/agent/chat.ts` / `src/components/TodoChat.vue`）。
> 这一版接的是**纯聊天**（不绑页面）；把页面能力交出去的那一版是 013。

## examples/ —— 对外示例与生产改造实验

| 路径 | 是什么 | 关键点 |
| --- | --- | --- |
| `examples/apps/retrofit-starter/` | Daylist Todo 的普通 Vue baseline + Pling 改造版，两个入口共用业务函数、文案与样式 | 最小可用改造：namespace、scope、action、record、只读 state、AgentDock；README 记录逐段改造理由与验证 |
| `examples/apps/retrofit-full/` | Northstar 订单工作台的普通 Vue baseline + Pling 改造版，含窄化外部 Surface | 一个 `orders.set_note` 业务工具，返回实存备注、同值重试无变更、回执与记录/弹窗一致；外部只开放 6 项能力，批准/重开/删除不可见 |
| `examples/demos/course-workspace*/` | 课程工作台的共享业务与五种运行形态：Vanilla、Vue 3、React 19、React 16.3、Vue 2.7 | 进阶 Guided Tasks、lookup 与 `searchAction`、行级 `TaskBinding`、`requiresRecord`、API-backed 读写与 read-after-write；五端共用任务定义和业务服务 |
| `examples/demos/course-create-directives-vue3/` | 创建课程的指令版对照 | 只用 `v-scope` / `v-record` / `v-tool`；弹窗初始关闭，助手自己点真实新建按钮；不引入任务层 |
| `examples/demos/course-workspace-vue3/` | 创建课程的持久目标版 | `pling.task.goal()` 只声明目标、约束和成功条件；字段与执行仍走真实页面动作；弹窗关闭后目标继续存在 |
| `examples/demos/bingcao-merchant-workflows-vue3/` | 冰草商家后台工作流案例 | 独立公开示例；保留原有页面与业务处理，对比基线和 Pling 模式；展示查学员、按门店时区预览重复排课、控件定位与可见结果 |
| `skills/retrofit-pling/SKILL.md` | 对真实项目做受控改造的 Skill | baseline 先行、能力清单人工确认、分组应用、危险边界停机、外部 allowlist 一致性测试；禁止 `click(selector)` / `eval` |
| `skills/pling-enterprise-integration/` | 企业接入总入口 Skill：源码阅读地图、框架接入手册、Surface / BFF / Gateway 开发、生产验收 | 明确四级接入边界、能力清单、四层 scope 交集、BFF page session、Agent token、审批与审计、持久化与故障矩阵；引用专项 retrofit / local MCP Skill |

## archive/ —— 历史快照（001–007，只读）

框架收敛进 `packages/` 之前的逐版记录。**每个快照自带一份当时的框架代码**，用于复现「哪一版得出了什么结论」。

| 编号 | 文件夹 | 目的 | 关键点 |
| --- | --- | --- | --- |
| 001 | `archive/001-m1-core-vue` | M1：`core` + **Vue** 适配器，最小闭环 | 验证 core/adapter 缝成立；core 内无一行框架代码 |
| 002 | `archive/002-vue-trigger-lab` | 实验：Vue 里如何**可靠触发**交互 | **证据**：DOM 模拟只对原生元素可靠；注入才 100% |
| 003 | `archive/003-vue-tool-demo` | 演示：左栏真实 todo / 右栏面板，两边调同一份函数 | 注入的 DX：包一层 `toolkit.tool(meta, fn)` |
| 004 | `archive/004-vue-element-tools` | **元素级 `v-tool`**：存量项目每元素一行，业务代码零改动 | 主路径定调；参数消失（= 元素级原子操作组合） |
| 005 | `archive/005-vue-order-admin` | 复杂场景：三个真实风险（保真度 / action 爆炸 / 输入序列） | `fidelity` + `warning`、`scope` + `setActiveScopes()`、`press` |
| 006 | `archive/006-vue-auto-scope` | **自动作用域 + 探索** | 裁剪 ≠ 信息丢失：`{ total, visible, hasMore }` + 滚动探索动作 |
| 007 | `archive/007-vue-auto-target` | **动作目标自动定位** | `Fidelity` 三档（high/auto/low）；候选按原语区分；不瞎猜 |

### 演进主线（一句话版）

```
001 内核与适配器分开 → 002 证明「注入才可靠」 → 003 注入的省事写法（函数级）
→ 004 声明贴到元素上（主路径） → 005 三个真实风险 + 解法 → 006 裁剪自动化 + 模型知道「还有更多」
→ 007 注册期自动定位动作目标（组件库场景下 low 变 auto）
→ 收敛：框架进 packages/，业务进 cases/，历史进 archive/
```

## 参考基线（opensource/，只读）

| 文件夹 | 是什么 | 我们用它做什么 |
| --- | --- | --- |
| `opensource/lesson13-production` | Node Agent 运行时（工具注册 / 权限 / 审批 / 上下文 / 记忆 / 技能 / MCP / 网关 / 观测 / 评测） | 移植运行时的范式来源，1:1 映射到浏览器 |
| `opensource/qwen-code-main` | Qwen Code 开源 Agent（`tools/`、`permissions/`、`confirmation-bus`、`hooks`、`skills`、`subagents`） | 同范式的大规模工程印证 |

## 设计文档（docs/）

| 文件 | 内容 |
| --- | --- |
| `docs/ROADMAP.md` | **主线路线图**：稳定性 → 接入 → Surface 安全 → 多框架 → 文档发布的优先级、验收标准与暂缓项 |
| `content/TUTORIAL-OUTLINE.md` | **教程主目录 v1.12（已定型）**：章节 ID、英文规范标题、中文工作标题、路由、顺序、可见性与状态的唯一真相；覆盖 170 个内容单元，其中 166 个双语正文对、4 个站点生成页 |
| `docs/TUTORIAL-BLUEPRINT.md` | **教程蓝图 v0.2.8（已对齐）**：一个站点 + 共享概念主干 + Vue 3 / React / Vanilla-jQuery / Vue 2 Legacy 四条学习线；Mission / Surface / Protocol Spec 作为一级产品面；章节承诺、支持级别、内容矩阵与评审流程；目录契约见 `content/TUTORIAL-OUTLINE.md` |
| `docs/tutorial/README.md` | **教程工作区说明**：双语稿、评审卡、可运行夹具与 `website/` 的晋级规则；当前正文位于 `content/tutorial/` |
| `docs/STAGE-01.md` | **阶段总结 01**：信条、结论演化、实验证据、未决问题、下一步 |
| `docs/VISION.md` | 愿景、定位、目标用户、设计信条、非目标、成功标准 |
| `docs/BRAND.md` | **命名与品牌**：为什么叫 Pling（Page + ling / 页灵 / π）、写名字的约定、代码命名现状（`@plingjs/*` 已统一；`archive/` 冻结例外） |
| `docs/ARCHITECTURE.md` | 架构设计：分层、UI 原语表、执行流水线、上下文循环、部署拓扑、安全模型、里程碑 |
| `docs/AGENT-01.md` | **agent 层规划与 M1 落地**：分层、同构缝、lesson13 移植对照、三条硬约束、M1–M4 |
| `docs/TASK-01.md` | **Guided Tasks 设计契约**：任务定义/运行状态、引用查找、API/UI 双执行、四框架 demo 与教程计划 |
| `docs/SURFACE-01.md` | **Agent Surface 总纲**：第三方 Agent 接入、能力/上下文/控制三平面、信任模型、协议 0.1、与 MCP 的关系、基准与分阶段路线。后续协议与外部 Agent 工作以此为准 |
| `docs/PRODUCTION-01.md` | **M3.2 生产适配蓝图**：Postgres 事实来源、凭证 / outbox 事务、Redis 限流 / 重放、SSO、审计、审批、故障矩阵与两副本验收；配套 `docs/production/` 下的 DDL 与 Lua 参考 |
| `docs/STATE-01.md` | **状态暴露**：为什么只读视图、为什么不倒 store、有界序列化阈值、落点与验收 |
| `docs/UI-01.md` | **内核视觉与交互合同**：plain 素白主题、fused 默认布局、canonical class、消息 / composer / 任务轨道与兼容策略 |
| `docs/PROJECTION-01.md` | **页面投影**：open Shadow DOM 组合树、同源 iframe 运行时共享与坐标投影、页面身份所有权、跨层滚动、安全边界与非目标（M4.10） |
| `docs/CONTINUITY-02.md` | **跨上下文任务连续性**：MPA continuity / Surface / delegation 的边界，任务状态机、`sessionId + revision`、`ownerId + leaseId`、只读跟随 / 手动接管 / fork、恢复与不恢复、失败矩阵、跨标签页本地适配、跨设备 HTTP authority 与 Postgres 生产适配器参考（自动接管 / 设备配对 / 跨设备审批未做） |
| `docs/TRUST-01.md` | **前端确认与后端授权边界**：L0–L3 分层、默认零后端、何时才升级到 044、职责划分与反模式 |
| `docs/BENCH-01.md` | **Surface 0.1 单站点基准**：24 条任务、Surface / DOM+Playwright 对照、指标、G0–G2 验收门槛与证据格式；046 的实现以此为准 |
| `docs/BENCH-02.md` | **第二夹具与跨结构验证**：047 的三步向导、13 条任务、两条确定性 arm、全量真模型 screening 结果、重复运行入口、敏感值两层验收口径与“不提前宣称泛化”的边界 |
| `docs/GLOBAL-01.md` | **全球化与多语言策略（English-first）**：英文 source of truth、中文第一优先、Tier 2 语言、文档 root、公开仓库边界、品牌表达与 E0–E4 顺序 |
| `docs/BUSINESS-01.md` | **商业化讨论稿**：许可证（Apache-2.0 / MIT）、护城河、Community / Team / Business / Enterprise、Pling Cloud、Surface Gateway、白标能力的边界；含产品蓝图、控制面功能全景与企业痛点映射 |
| `docs/ERRORS-01.md` | **错误码与错误文案策略**：code = 协议、message = 表现；命名、兼容性、i18n、HTTP 映射、安全规则与迁移顺序 |
| `docs/MODEL-ACCESS-01.md` | **模型访问与在线 Demo 策略**：`direct / gateway / demo / BYOK / external-agent` 五种模式、公开 Demo 的密钥与预算边界、失败降级、框架配置边界与验收清单 |
| `docs/INDEX.md` | 本文件：仓库结构 + 案例索引 + 教程索引 |

## 未决 / 已知问题（跨案例）

- ~~**action id 字符集**~~ → **已做**：`packages/core/src/ids.ts` 的 `toolNameOf()` 把 `approve@order:SO-1001` 合法化为模型可用的 function name；`packages/agent/src/protocol.ts` 处理同快照撞名并维护 id ↔ name 映射。审计、确认与错误文案仍使用原始 id。
- **低保真度（low fidelity）怎么变成可靠**：
  1. ~~自动定位内层原生元素~~ → **007 已做**（现落在 `packages/vue/src/target.ts`）。
  2. ~~**后置条件**~~ → **已做**：`expect` 让开发者声明「执行后怎么算成功」，执行器等待条件成立；超时返回 `EXPECTATION_FAILED`，而不是把「点了但没效果」报成成功。实现见 `packages/core/src/{types,executor}.ts`，案例见 021 与 047。
  3. **组件语义（未做）**：`auto` 只解决「点哪儿」，不解决「先展开再选」这类多步交互（如 `<el-select>`）。
- ~~**迁移成本只能靠嘴说**~~ → **011 已量化**：造了一个真实感的存量项目（Pinia + 自研组件库 + 13 个业务源码文件）真的迁一遍，`scripts/measure-migration.mjs` 逐文件行级 diff，结论是 **13 个文件只动 2 个、7 处声明**，store / 组件库 / 数据层逐字节没变；`test/migration-cost.test.ts` 把这组数字钉成回归。口径与取舍见 `cases/011-vue-legacy-migration/docs/TUTORIAL.md`。顺带确认：**自研下拉（无原生 `<select>`）这类多步交互仍是唯一需要写 `run` 的地方**，把上面那条「组件语义」缺口从定性变成了可复现的具体形态。
- **搜索优于滚动**：006 给了滚动探索手段，但页面本身有搜索框时，先搜索通常比滚动更省 token——还缺「框架主动推荐更便宜路径」的机制。
- **面板类 UI 必须脱离文档流**：面板内容随可见性增减，若参与文档高度会造成「滚动 → 面板变矮 → 文档变矮 → scrollTop 被夹回」的自咬回路（实测见 `archive/006-vue-auto-scope/docs/TUTORIAL.md` 的「踩坑」一节）。
- ~~**状态暴露（state）缺失**~~ → **010 已做**：`useAgentState(key, read)` 一行声明，core 有界序列化后进 `<page_data>`；008 / 009 的 `snapshot.state` 仍是 `{}`（它们没暴露），010 起示例齐全。遗留的 `packages/vue/src/adapter.ts` 也已收敛成主路径之上的兼容薄壳（同一个注入 key），双 key 坑消失。取舍见 `docs/STATE-01.md`。
- **状态暴露仍需守住的边界**：字段白名单由开发者维护，Pling 不替业务判断某个字段是否敏感；`sanitizeState` 只做有界序列化，不推断业务敏感性，要防泄漏仍应避免把原始记录、凭证或整张表写进 `read()`。Pinia / Vuex 已由 `useAgentStoreState()` 支持白名单读取（039）。
- ~~**模型接入（M2）**：`@plingjs/agent` 的循环已经能跑，但 `Llm` 目前只有脚本实现（`createReplayLlm`）。~~ → **已完成**：OpenAI 兼容 `createOpenAiLlm` + 流式 SSE + 重试熔断；测试期可用 dev proxy，上线走 `@plingjs/server` 薄网关（031）。
- **远端会话未实现（M4）**：`AgentSession` 接口已定义，仓库目前只有 `createLocalSession`；没有 `RemoteSession` / `createRemoteSession` 可用实现。
- ~~**快照组装偏简单**：动作列表按注册顺序截断到 40 条 + 告知「还有 N 个」；同类行内动作折叠只应用在错误提示里，未应用到动作列表。~~ → **S2b 已做**（018，§15）：动作列表先**按类折叠**（同类行内动作 → 一条 `record` 模板）再截断，`O(行 × 动作)` 降到 `O(动作)`，42 行订单的清单不再靠截断；错误提示 / 行数据提示也用同一份折叠结果。**还没做**：按信息量排序（全局动作优先）、引用「此刻不在可见区」的记录。
- ~~**行内动作只暴露给「此刻可见」的行**~~ → **S12 已改进**（034，`docs/PERCEPTION-01.md` §31）：
  活跃区域内、但滚在视口外的行内动作不再从世界里消失，而是进入 `offscreenRecordActions`；
  `recordIds` 让模型仍能按 id 引用它们，执行前自动 `reveal` → `settle` → 复查。
  只有**不可见的全局动作**仍需靠搜索 / 探索动作带回可见区。可见性判定本身仍是同步几何读
  （`packages/vue/src/scope.ts`），滚动后由 `settle` 保证读的是终态。
- ~~**平滑滚动 / 一帧 settle 的时序坑**~~ → **S4b 已修**（022，`docs/PERCEPTION-01.md` §20）：
  `@plingjs/core` 的 `pending.ts` 记「还有几件事在飞」，`@plingjs/vue` 的 `scroll.ts` 把滚动报进去
  （capture 监听 + 发起前先登记 + 安静 120ms 算停），`defaultSettle` 变成「宏任务 → 等页面停下来 → 一帧」。
  案例 022 的成对对照钉住了它：不等落定 → `changed.observed=false` + 告警（而 60ms 后位置真的到了）；
  等落定 → 回执如实说出滚进 / 滚出了哪些动作。**还没做的**：CSS 动画 / transition 的独立信号、
  `settle` 超时可配、iframe 内第三方滚动事件不冒泡。下面这段是当时的记录（保留作证据）：
- **（已修，留档）平滑滚动 / 一帧 settle 的时序坑**：
  `pling_reveal_*` / `pling_scroll_*` 与 `scroll` 原语全部写死 `behavior: "smooth"`
  （`packages/vue/src/directive.ts:520`、`packages/vue/src/directive.ts:554`、`packages/vue/src/dom.ts:74`），
  可见性却是**同步几何判定**（`packages/vue/src/scope.ts:156` / `:163` / `:186` 的 `getBoundingClientRect()`），
  而循环只等一帧（`packages/agent/src/loop.ts:138` 的 `defaultSettle` = 一个宏任务 + 一个 rAF）。
  平滑滚动要 300–500ms，于是「滚动 → 取执行后快照」发生在滚动途中，产生三个连锁误判：
  `changed` 误报「无变化」并告警、`isAvailable()` 仍说「不在视口内」、该区域里的动作也进不了快照。
  8 个案例用到 `v-scope`（008/009/010/011/013/014/015/016），42 行订单列表正是主场。
  **测试为什么没抓到**：`packages/vue/test/auto-scope.test.ts:158` 手动调 `containerObserver(...).sync(...)`
  直接给了结果、绕过了时序；案例业务层也全是同步的，没有真实异步。
  修法见 S4b（已落地：`docs/PERCEPTION-01.md` §20，案例 022）。

- **复合动作（S6a）没做的**（见 `docs/PERCEPTION-01.md` §21.7）：
  流程内不做条件 / 循环（刻意）；真模型选流程靠提示引导、不做硬拦截（§21.8）；
  失败后**从第 N 步续跑**（现在只能「单独调用剩下的步骤」，重跑整条会重做前几步）；
  「代价与可逆性」（不可逆 vs 可撤销、影响范围「影响 12 条」）；
  「输入的语义」（值域 / 格式约束、异步来的下拉项、拖拽 / 上传 / hover 这些本质是**序列**的输入）。
  另外：流程的「一份证据」会撞上 016 的行预算 —— 改动排队在第 31 行之后的记录时，
  回执只能如实说「没有观察到变化」（案例 023 里有一条测试钉住了这个边界）。
- **授权粒度可配置**：目前「始终允许」按动作形状记（`approve@order:`）；后续可加「按 kind 全量授权」档位（对应 Qwen Code 的 `ApprovalMode.AUTO_EDIT`）。
- **确认闸门没有倒计时 UI**：超时按拒绝处理（逻辑已测），但面板不显示剩余时间。
- ~~**层叠（模态 / 抽屉 / 下拉）**~~ → **015 已做**：遮罩下的元素以前几何上「可见」、会被判成可操作
  （点下去实际点到遮罩，而 `element.click()` 又真的生效，于是 agent 做到了人做不到的事）。
  现在靠两层判据判成「存在但不可用 + 原因」：语义信号（祖先 `inert` / `aria-hidden` / `hidden`，
  真实 UI 库打开模态就这么干）与几何信号（命中测试 `scopes.coverOf`）。open Shadow DOM 与
  同源 iframe 已使用投影后的命中测试（065 / 066）。**还没做的**：closed shadow root / 跨域 iframe，
  以及「框架替你把弹窗关掉」（现在只如实告知，关弹窗由模型自己做）。
