# 案例索引（INDEX）

> 记录每个文件夹是干什么的。**新增 / 移动案例后必须更新此表。**
> 每个案例自带教程：`cases/<folder>/docs/TUTORIAL.md`（介绍 / 快速上手 / 详细功能 / API 参考）。

## 仓库结构

```
packages/   框架（唯一真相）      core = 框架无关内核；agent = agent 层；vue = Vue 适配器 + 界面
cases/      业务案例（零框架代码） 008 起
archive/    历史快照（001–007）   框架收敛前的逐版证据，只读
scripts/    仓库守卫脚本           边界检查：框架不碰业务、业务不含框架实现
```

规则见根目录 `AGENTS.md`。一句话：**框架只在 `packages/` 演进，业务只在 `cases/` 演进，历史进 `archive/`。**

## packages/ —— 框架

| 包 | 内容 | 教程/说明 |
| --- | --- | --- |
| `@pageelf/core` | 类型契约 / 注册表（动作 + **记录 records**）/ UI 原语 / 权限 / 单动作执行流水线（`createExecutor`）+ 简单循环（`createRuntime`）+ 状态有界序列化（`sanitizeState`） | `packages/core/README.md` |
| `@pageelf/agent` | 会话循环（含**纯聊天模式**：不绑页面）/ 上下文组装（动作 + **行数据 `renderRecords`** + 不可用 + 状态）/ 模型协议（id↔name）/ 确认闸门 / 钩子 / 观测 / 评测 / 脚本模型 / 真模型适配器（OpenAI 兼容 `/chat/completions`）/**模型配置**（`config.ts`：默认值←环境变量←显式，三层合并 + 限额校验 + 就绪提示）/**会话接线**（`runtime.ts`：`createAgentRuntime`） | `packages/agent/README.md` |
| `@pageelf/vue` | `createPageelf` / `v-tool`（含字符串简写 `v-tool="'说明'"`）/ **`v-record`（把 `v-for` 的一行变成可读记录）** / `v-scope` / `useAgentState` / 目标解析 / 可见性裁剪 / `AgentPanel` / `AgentChat` / **`AgentDock`**（自接线的悬浮入口：一个标签接完；面板两个页签：对话 / **最近操作**） | `packages/vue/README.md` |

设计文档（`docs/`）：`VISION.md`（方向）· `ARCHITECTURE.md`（分层）· `AGENT-01.md`（agent 层）·
`STATE-01.md`（状态暴露）· **`PERCEPTION-01.md`（感知/行为能力清单 + S1–S6 路线，进行中）**。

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

## cases/ —— 业务案例

| 编号 | 文件夹 | 业务 | 用到的框架能力 | 状态 |
| --- | --- | --- | --- | --- |
| 008 | `cases/008-vue-order-admin` | 订单后台：搜索 / 状态筛选 / 排序 / 42 行列表 / 操作审计日志 | `@pageelf/vue` 全量（声明、自动作用域、保真度阶梯、`AgentPanel`） | 已完成（8 业务测试 + 教程） |
| 009 | `cases/009-vue-order-admin-agent` | 008 的业务 + **agent 闭环**：一句话 → 多步操作 → 业务真的改变 | `@pageelf/agent` 全量（循环、确认闸门、钩子、观测、评测、脚本模型、页面落定）+ `<AgentChat>` | 已完成（19 测试 + 教程） |
| 010 | `cases/010-vue-order-admin-state` | 009 的业务 + **状态暴露**：agent 还知道「页面此刻是什么样」（筛选 / 搜索 / 排序 / 筛剩几条），并据此少做无用动作 | `useAgentState` + 有界序列化 + `<page_data>` + `<AgentChat>` | 已完成（24 测试 + 教程） |
| 011 | `cases/011-vue-legacy-migration` | **迁移演练**：造一个真实感的存量项目（Pinia + 自研组件库 + 13 个业务源码文件，零 pageelf 依赖），迁到 `src/` 并量化成本 | 同上（`v-tool` / `v-scope` / `useAgentState`）+ 迁移量化脚本 | 已完成（14 测试 + 教程） |
| 012 | `cases/012-vue-todo-complete` | **基线对照 + 首次接入**：完整版 Todo（新增 / 勾选 / 内联编辑 / 删除 / 批量 / 筛选 / 搜索 / 优先级 / 持久化）保持零框架改动；外面加一层**纯聊天**入口（`agent.config.ts` 配模型，会话不绑页面） | `@pageelf/agent`（`createOpenAiLlm` + `createLlmChain` + `createLocalSession` 聊天模式）；**不含** `@pageelf/vue` | 已完成（56 测试 + 教程） |
| 013 | `cases/013-vue-todo-agent` | **最小闭环**：012 的业务原样（逻辑零改动），4 个组件加 `v-tool`；聊天里一句话 → 连续多步 → 业务真的改变 | `@pageelf/vue`（`v-tool` + `AgentChat`）+ `@pageelf/agent`（`registry` + 确认闸门） | 已完成（57 测试 + 教程） |
| 014 | `cases/014-vue-todo-dock` | **接入成本收敛**：013 的业务原样（逻辑零改动，只多了 1 处 `confirm: true` 声明），把 `App.vue` 里的接线搬进框架 —— 页面里只剩一个 `<AgentDock />`；入口回到悬浮按钮 + 抽屉 | `@pageelf/vue` 的 `<AgentDock>` + `@pageelf/agent` 的 `createAgentRuntime` / `resolveAgentConfig` + **声明式确认**（`v-tool` 的 `confirm`） | 已完成（52 测试 + 教程；真模型 2 个默认跳过） |
| 015 | `cases/015-vue-order-admin-overlay` | **层叠**：010 的业务 + 一个真实编辑弹窗。弹窗打开时底层整片页面的动作不可用（连搜索 / 筛选也被盖住），原因可读；弹窗自己的动作照常可用。demo 已改成**浮窗 + 演示控制台**：业务侧只剩一个 `<AgentDock />` | `inert` / `aria-hidden` 语义信号 + `scopes.coverOf` 命中测试 + 快照 `unavailable`（同形状折叠）+ `v-tool` 的 `available` + `AgentDock` 的「最近操作」页签 + `minActionIntervalMs` | 已完成（42 测试 + 教程） |
| 016 | `cases/016-vue-order-records` | **记录（S2a）**：015 的业务 + **一行** `v-record="order"`。模型从「只能照着动作清单点名」变成**读得到每行的字段**，于是能回答「找出金额最高的那一笔」这种基于数据的问题。42 行 × 3 个行内动作 = 126 个 id（只能截断），记录则是 O(字段) 且明说「还有 N 条」 | `v-record`（傻瓜式 / 完整写法）+ core 的 `declareRecord` / `RecordLimits` + `renderRecords` + `<AgentPanel>` 的行数据读数 | 已完成（51 测试 + 教程） |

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
| `docs/STAGE-01.md` | **阶段总结 01**：信条、结论演化、实验证据、未决问题、下一步 |
| `docs/VISION.md` | 愿景、定位、目标用户、设计信条、非目标、成功标准 |
| `docs/ARCHITECTURE.md` | 架构设计：分层、UI 原语表、执行流水线、上下文循环、部署拓扑、安全模型、里程碑 |
| `docs/AGENT-01.md` | **agent 层规划与 M1 落地**：分层、同构缝、lesson13 移植对照、三条硬约束、M1–M4 |
| `docs/STATE-01.md` | **状态暴露**：为什么只读视图、为什么不倒 store、有界序列化阈值、落点与验收 |
| `docs/INDEX.md` | 本文件：仓库结构 + 案例索引 + 教程索引 |

## 未决 / 已知问题（跨案例）

- **action id 字符集**：005 起出现 `approve@order:SO-1001` 这类 id，含 `@` / `:`；OpenAI function name 只接受 `[a-zA-Z0-9_-]`，真接模型前需要一层 id ↔ name 映射。
- **低保真度（low fidelity）怎么变成可靠**：
  1. ~~自动定位内层原生元素~~ → **007 已做**（现落在 `packages/vue/src/target.ts`）。
  2. **`verify` 后置条件（未做）**：让开发者声明「执行后怎么算成功」，框架据此判定效果，把「执行成功但没效果」变成可判定的失败。
  3. **组件语义（未做）**：`auto` 只解决「点哪儿」，不解决「先展开再选」这类多步交互（如 `<el-select>`）。
- ~~**迁移成本只能靠嘴说**~~ → **011 已量化**：造了一个真实感的存量项目（Pinia + 自研组件库 + 13 个业务源码文件）真的迁一遍，`scripts/measure-migration.mjs` 逐文件行级 diff，结论是 **13 个文件只动 2 个、7 处声明**，store / 组件库 / 数据层逐字节没变；`test/migration-cost.test.ts` 把这组数字钉成回归。口径与取舍见 `cases/011-vue-legacy-migration/docs/TUTORIAL.md`。顺带确认：**自研下拉（无原生 `<select>`）这类多步交互仍是唯一需要写 `run` 的地方**，把上面那条「组件语义」缺口从定性变成了可复现的具体形态。
- **搜索优于滚动**：006 给了滚动探索手段，但页面本身有搜索框时，先搜索通常比滚动更省 token——还缺「框架主动推荐更便宜路径」的机制。
- **面板类 UI 必须脱离文档流**：面板内容随可见性增减，若参与文档高度会造成「滚动 → 面板变矮 → 文档变矮 → scrollTop 被夹回」的自咬回路（实测见 `archive/006-vue-auto-scope/docs/TUTORIAL.md` 的「踩坑」一节）。
- ~~**状态暴露（state）缺失**~~ → **010 已做**：`useAgentState(key, read)` 一行声明，core 有界序列化后进 `<page_data>`；008 / 009 的 `snapshot.state` 仍是 `{}`（它们没暴露），010 起示例齐全。遗留的 `packages/vue/src/adapter.ts` 也已收敛成主路径之上的兼容薄壳（同一个注入 key），双 key 坑消失。取舍见 `docs/STATE-01.md`。
- **状态暴露还没做的**：`description` 只给面板看、没进模型上下文；Pinia / Vuex 没有一等公民适配器（刻意，用「挑视图」模式）；`sanitizeState` 不管数据敏感性（要防泄漏得靠开发者不写进 `read()`）。
- **模型接入（M2）**：`@pageelf/agent` 的循环已经能跑，但 `Llm` 目前只有脚本实现（`createReplayLlm`）。真模型待补：OpenAI 兼容的 `createOpenAiLlm` + 流式 SSE + dev proxy 规避 CORS；上线经薄 Node 层（服务端 cookie/JWT → 企业后端鉴权 → 模型），密钥不进浏览器。
- **`RemoteSession` 未实现（M4）**：`AgentSession` 契约已定，循环同构缝已切（`LocalSession` / `RemoteSession`），远端实现待补。
- **快照组装偏简单**：动作列表按注册顺序截断到 40 条 + 告知「还有 N 个」；尚未按信息量排序（同类行内动作折叠只应用在错误提示里，未应用到动作列表）。
- **行内动作只暴露给「此刻可见」的行**：42 行列表默认只暴露 9 行（18 个行内动作），想操作特定行要先搜索 / 滚动把它带进可见区（009 的脚本任务因此都写成「先搜索、再操作」）。可见性已从「观察器回调缓存」改成**同步几何判定**（`packages/vue/src/scope.ts`，观察器只负责通知）：实测发现元素被复用 / 移动后缓存会过期，导致模型「刚搜出来就操作」拿到 `ACTION_NOT_FOUND`（3 次里挂 1 次）。另外循环每轮取快照前会 `await settle()`（默认一轮宏任务 + 一帧）等 Vue 把 DOM 更新落地。
- **授权粒度可配置**：目前「始终允许」按动作形状记（`approve@order:`）；后续可加「按 kind 全量授权」档位（对应 Qwen Code 的 `ApprovalMode.AUTO_EDIT`）。
- **确认闸门没有倒计时 UI**：超时按拒绝处理（逻辑已测），但面板不显示剩余时间。
- ~~**层叠（模态 / 抽屉 / 下拉）**~~ → **015 已做**：遮罩下的元素以前几何上「可见」、会被判成可操作
  （点下去实际点到遮罩，而 `element.click()` 又真的生效，于是 agent 做到了人做不到的事）。
  现在靠两层判据判成「存在但不可用 + 原因」：语义信号（祖先 `inert` / `aria-hidden` / `hidden`，
  真实 UI 库打开模态就这么干）与几何信号（命中测试 `scopes.coverOf`）。**还没做的**：
  跨 iframe / shadow DOM，以及「框架替你把弹窗关掉」（现在只如实告知，关弹窗由模型自己做）。
