# Pling · 架构设计（v0 草案）

> 核心结论：**复用已被验证的 Agent 运行时范式（参考 `opensource/lesson13-production` 与 Qwen Code），把「工具」换域成「UI 原语」**；把创新预算集中花在两个新问题上。

## 1. 核心判断：我们不需要重新发明运行时

`opensource/lesson13-production` 已经是一套成熟的 Agent 运行时，与我们要做的事几乎 1:1 对应：

| Node Agent（参考） | Pling（浏览器） |
| --- | --- |
| `ToolDef { name, description, params, fn }` | `Action { id, primitive, description, params, kind }` |
| `registry.getSchemas()` | 同一套 OpenAI function-calling schema |
| `execute()` 流水线（查找→解析→权限→校验→执行→结构化错误） | 同构的前端流水线（§6） |
| `Kind = read / write / danger` | 原语 / 绑定的风险等级 |
| `PermissionManager` 三态确认（一次 / 始终 / 拒绝） | 页面内确认弹窗（策略由动作声明决定，面板不放开关） |
| `ApprovalFlow`（pending + 超时 fail-safe） | 浏览器内挂起审批 |
| `TieredContextManager`（token 预算 + 压缩） | 页面能力面 + 状态的 token 预算 |
| `memory / skills / hooks / telemetry / evaluate` | 平移 |

Qwen Code（`packages/core/src/tools/*` + `permissions/`、`confirmation-bus`、`hooks`、`memory`、`skills`、`subagents`）印证了同一套范式在大规模工程中的可行性。

**结论：不重新发明运行时，只解决下面两个新问题。**

## 2. 两个必须原创的新问题

1. **能力随 UI 生命周期动态增删**
   Node 工具是静态注册的；浏览器里的组件会挂载 / 卸载、`v-if` 切换、Modal 开合、按钮 `disabled`。
   registry 必须是**真实 UI 状态的实时投影**，而不是静态表；元素失效时必须能被检测（`ACTION_UNAVAILABLE`）。

2. **页面状态感知（读）显式化**
   Agent 决策前要知道「购物车几件、总价多少、表单填了什么」。
   除 Action（写）之外，需要并列原语：**State Exposure**（组件主动暴露响应式状态）。

## 3. 分层

- `@plingjs/core`——内核：Registry、Primitives、Schema、Runtime Loop、Policy、Context。
- `@plingjs/vanilla` / `@plingjs/react` / `@plingjs/vue`——适配器：元素绑定、生命周期同步、状态暴露。
- `@plingjs/server`（薄 Node 层）——认证代理（+ 可选编排）+ 审计 / 观测。
- `Pling devtools`——Inspector / 覆盖率 / 回放。

内核极薄且**不泄漏框架概念**；所有框架差异都关在适配器里。

## 4. UI 原语表（v0）

固定动词表——Agent 只被允许使用这些动词。**原语决定执行方式与参数形状，绑定提供语义与风险。**

| 原语 | 含义 | 参数 | kind 下限 |
| --- | --- | --- | --- |
| `click` | 点击元素 | `{}` | write |
| `type` | 填写文本（聚焦 + 设值 + 触发 input/change） | `{ text }` | write |
| `select` | 选择选项（dropdown / checkbox / radio） | `{ value }` | write |
| `scroll` | 滚动（到元素 / 到底 / 到顶） | `{ to }` | read |
| `navigate` | 路由跳转 / 打开链接 | `{}` | read |

> kind 规则：绑定必须声明 `read / write / danger`；省略时默认 **write**（fail-closed）。
> `read` 必须由开发者主动声明（如 Tab 切换、滚动），否则会走确认。
>
> 014 起再加一个**显式覆盖** `confirm`：`false` = 担保不问、`true` = 要问、`"always"` = 每次都问。
> `kind` + `confirm` 解析成一个 `approval`（`resolveApproval`），policy 只认它 —— 「要不要问」只有一个真相。
> 「不写 `confirm`」那一档的默认值可配（`VITE_AGENT_DEFAULT_APPROVAL=danger|kind`，默认 `danger`（不问），见 `packages/agent/src/config.ts`），
> 由适配器在声明期落到注册表（`registry.setDefaultApproval`）。

State Exposure（读，与 Action 并列）：

```js
agent.expose('cart', () => ({ count, total })) // 响应式、按需计算
```

### 4.0 代码落点（框架已收敛）

2026 起框架收敛：**唯一真相在 `packages/`**，`cases/` 只放业务，`archive/` 放逐版快照。

| 层 | 落点 |
| --- | --- |
| 框架无关内核（类型 / 注册表 / 原语 / 权限 / 流水线 / 循环） | `packages/core/src/` |
| Vue 适配器（`v-tool` / `v-scope` / 目标解析 / 可见性裁剪） | `packages/vue/src/` |
| 通用调试面板 | `packages/vue/src/components/AgentPanel.vue` |
| 业务接入范例 | `cases/008-vue-order-admin/` |

下面各小节的「来自 `archive/00X`」指的是该结论当年的实验快照，快照内自带当时的框架代码。

### 4.1 触发策略（实验结论，来自 `archive/002-vue-trigger-lab`）

原语「怎么被执行」有两条路：**DOM 模拟**（默认，best-effort）与**注入行为**（开发者给 handler / setter，100% 可靠）。
Vue 实测矩阵：

| 场景 | DOM 模拟 | 注入 | 组件方法 |
| --- | --- | --- | --- |
| 原生 `<input v-model>` | ✅ | ✅ | — |
| 原生 `<button @click>` | ✅ | ✅ | — |
| 自定义输入组件（失焦才提交） | ❌ | ✅ | — |
| 自定义下拉（非原生 select） | ❌ | ✅ | ✅ |
| 回车提交（`@keydown.enter`） | ✅ | ✅ | — |
| 状态在独立 store 里 | ❌ | ✅ | — |
| contenteditable | ✅ | ✅ | — |

**结论**：

1. DOM 模拟只对「原生元素 + 直接绑定」可靠；一旦跨组件边界、状态活在 store / 框架里就失效。
2. **地基应是「注入行为」（对应 Node 版 `ToolDef.fn`）；DOM 模拟只是可选的 best-effort 默认。**
3. 框架应向开发者 / DevTools **暴露每个绑定的「触发保真度」**（原生=高；仅 DOM 模拟=可能不准）。

### 4.2 注入式工具的开发者体验（来自 `archive/003-vue-tool-demo`）

§4.1 的结论是「地基 = 注入行为」。那"注入"的开发者体验究竟长什么样？003 给了一个具体答案：

- 开发者写**普通函数**，用 `toolkit.tool(meta, fn)` 包一层；用法完全不变（`@click="addTodo(text)"`）。
- 右栏工具面板 / 未来的 agent 调 `toolkit.invoke(id, args)`，**调的是同一个 `fn`**——效果必然一致。
- 所有调用（界面 / 面板 / agent）都经过统一 `dispatch`，可挂**拦截器**（日志、权限、审计、观测）。

即：**"插入 / 拦截"以最小负担落地——包一层函数，用法不变。**

```ts
const addTodo = toolkit.tool(
  { id: "add_todo", description: "新增一条待办", params: [{ name: "text", label: "内容" }] },
  (text: string) => { todos.push({ id, text, done: false }); },
);
```

### 4.3 元素级声明：`v-tool`（来自 `archive/004-vue-element-tools`）

对**存量 Vue 项目**来说，"逐函数包裹"改造太重；而 tool 的作用对象本就是"用户可操作的元素"——和 `@click` 同一落点。于是主路径定为**元素级声明**：

```html
<input v-model="draft" @keydown.enter="addTodo" v-tool="{ id: 'draft_input', desc: '待办内容输入框' }" />
<button @click="addTodo" v-tool="{ id: 'add_todo', desc: '把输入框内容添加为一条待办' }">添加</button>
```

- **业务代码零改动**：函数、`v-model`、`@click` 一行不动，每元素只加一行 `v-tool`。
- **执行**：默认 DOM 模拟（该元素本就有原生绑定）；不可靠时就地升级为注入 `v-tool="{ desc, run: handler }"`。
- **参数消失**：不再需要函数形参。「搜索笔记本」= 对输入框 `type` + 对按钮 `click`。
  即 **业务流程 = 元素级原子操作的组合**，与最初定的「UI 原子操作」一致。
- 右栏工具面板**自动**从 `v-tool` 收集，无需手写对照表。

> 层级的定位：元素级声明是**主路径**；`toolkit.tool()`（§4.2，逐函数注入）与 store 自动暴露（零改动）是**补充**——用于"界面上没有对应元素、但 agent 该能做"的操作。

### 4.4 保真度 · 作用域 · 输入序列（来自 `archive/005-vue-order-admin`）

§4.3 遗留的三个风险，在 005 的真实场景里各自给出机制：

**① 自定义组件的 DOM 模拟不可靠 → `fidelity`**

- 自动推断：给了 `run` → `high`；原生可交互元素（button / a / input / select / textarea）→ `high`；其余（自定义组件根元素）→ `low`；可用 `fidelity` 覆盖。
- 低保真度的执行结果携带 `{ fidelity: "low", warning: "仅 DOM 模拟，效果未验证" }`，供 DevTools / agent 提示。
- 解法始终是**就地注入**：`v-tool="{ desc, run }"`。

**② 列表 action 爆炸 → `scope` + `setActiveScopes()`**

- `v-tool` 可声明 `scope`（如 `order:SO-1024`）；省略即全局动作（始终暴露）。
- App 调 `pling.setActiveScopes([...])` 声明"当前活跃作用域"（如当前窗口 / 当前展开的行）。
- `snapshot()` 只暴露"全局 + 活跃作用域内"的动作，并给出 `total`（裁剪前）便于观察。
- 实测：42 行 → 84 个行内动作，裁剪到 10 行窗口 → 20 个。
- 附带结论：动作是**元素级**的，未渲染的行天然不产生动作（分页 / 虚拟滚动即自动裁剪）。

**③ 输入不是一次 `type` → 新增 `press` 原语**

- 输入常是"聚焦 → 输入 → 回车 / 失焦"的序列；`press` 补上最后一环。
- 一个元素可挂多个 `v-tool`（传数组），如搜索框同时声明 `type` 与 `press(Enter)`。
- 组合视角：`type(input)` + `press(input, Enter)` 两步 = 一次搜索。

## 5. 核心对象

- **Binding（绑定）**：元素 + 原语 + 语义 + kind + 参数 schema，随组件生命周期注册 / 注销。
- **Action（能力单元）**：给模型看的形态——`{ id, description, params, kind }`，由 Binding 投影而来。
- **Snapshot（页面快照）**：`app → page → region → action` + `unavailable`（存在但此刻不可用的动作，带原因）
  + 暴露的状态值，是交给模型的「世界观」。
- **Runtime（执行器）**：tool-calling 循环 + 原语执行 + 观察 + 重规划。
- **Policy（策略）**：风险分级 + 确认 + 会话级授权 + 审计。

## 6. 执行流水线（镜像参考实现）

```
execute(actionId, args)
  ├─ 1. 解析 actionId → Binding（不存在: ACTION_NOT_FOUND）
  ├─ 2. 解析参数 JSON（模型输出，容错）
  ├─ 3. Policy 决策（approval: none 放行 / ask 确认 / ask-always 每次确认；fail-closed）
  ├─ 4. 参数校验（基于原语 + 绑定的 schema）
  ├─ 5. 元素可用性检查（仍挂载 / 未 disabled / 可见 / `available` 声明的前置条件）
  │      → 否则 ACTION_UNAVAILABLE，**并带上原因**（原因就是模型下一步该做的事）
  ├─ 6. 通过适配器执行原语（真实 DOM 操作）
  ├─ 7. 观察结果（路由是否变化 / 状态是否变化），刷新快照
  └─ 8. 结构化返回 {"result": ...} 或结构化错误
```

## 7. 上下文与循环

- **快照即上下文**：只发送「当前作用域」内的 action + 状态。大型应用靠分层 + 检索 + token 预算裁剪。
- **导航后失效**：`navigate` 成功后旧快照作废，重新采集。
- **防失控**（沿用参考实现）：`MAX_TURNS`、**原地打转检测** `LOOP_THRESHOLD`、错误预算 `ERROR_BUDGET`。
  打转只算两种：同一批（一次模型响应）里的完全重复、跨轮**连续**同样的调用；中间做了别的事就重新计数
  —— 「填内容 → 提交」这种天生要重复的流程不能被误伤（014 真机实测踩过）。

## 8. 部署拓扑与认证

```
[浏览器: Pling runtime + 循环]
   │  用户会话；发送「问题 + 快照」，接收流式回复
   ▼
[Pling 薄 Node 层]           ← 我们
   │  服务端凭证（cookie / JWT）→ 企业后端鉴权 → 模型
   ▼
[企业后端 / 模型网关] → LLM
```

- 模型密钥**永不进入浏览器**。
- 浏览器持有用户会话，所以 Agent 是「以用户身份」操作（同源、同 cookie）。
- **待定决策**：循环放浏览器还是 Node 层？倾向 v1 放浏览器（低延迟、流式、动作本就在本地执行），Node 层做透明代理 + 认证 + 审计；若企业强要求服务端审计 / 策略 / 计费，再切到 Node 层编排。

## 9. 安全模型

- **攻击面 = 声明面**：无兜底 ⇒ Agent 能做的事严格等于开发者声明过的事。
- 三态确认 + 会话级 `alwaysAllow`（不跨会话污染）。
- 全量操作审计：谁、在什么页面、触发了什么原语、结果如何。
- `danger` 类动作永远强制确认，不提供「始终允许」。

## 10. 里程碑

- **M0** 设计文档（本文件）。
- **M1** `core` + `vanilla` 适配器：5 个原语 + 页面内问答入口；测试期**直连第三方 LLM**；无鉴权。
- **M2** `react` / `vue` 适配器 + State Exposure + Inspector（实时看注册了什么）。
- **M3** 薄 Node 层（认证代理 + 审计）+ 覆盖率报告 + 评测集。
  网关切片已落地（案例 031）：OpenAI 兼容代理 / 服务端密钥 / 鉴权钩子 /
  固定上游 / 模型白名单 / 请求体与超时限额 / 审计元数据 / SSE 透传；覆盖率诊断已落地（案例 032）：
  Vue 挂载范围的只读交互声明扫描；评测集已落地（案例 033）：`runEvaluation()` 同时断言动作过程、
  回答事实、工具错误预算与 `verify` 业务结果，脚本模型和真模型共用同一套 cases。

## 11. 待决问题

1. 循环放浏览器还是 Node 层？（见 §8）
2. `kind` 省略时的默认值：`write`（安全）还是必须显式声明？
3. **State Exposure 的 API 形态（已决定「专门再做」）**：`agent.expose` vs `useAgentState` hook 尚未定；需要一并考虑 Pinia / Vuex 这类 store 的接入方式（订阅、按需裁剪、避免把整个 store 塞进上下文）。定稿前，`packages/vue/src/adapter.ts` 里的 `useAgentState` 原样保留，它是目前唯一的实现。
4. 大型应用的「作用域 / region」如何定义与分页？
5. ~~覆盖率长什么样、DevTools 如何提示「这块还没声明」？~~ → **已落地（032）**：`pling.inspectCoverage()` + `<AgentPanel>` 只读扫描。
6. ~~M3 的评测集怎么定义「做成了」？~~ → **已落地（033）**：过程（动作 / 错误预算）+ 结果（`verify` 业务状态 / 路由）双断言；报告带失败原因、轮数与耗时。

## 12. 下一阶段：Agent Surface

现有架构把 Agent 运行时放在页面内，由 `@plingjs/agent` 消费 `Registry`。下一阶段新增
`@plingjs/surface`：**同一份 Registry，投影成外部 Agent 可发现、可调用、可审计的协议面**。

```text
页面内 Agent ─┐
外部 Agent  ──┼──> Registry / Snapshot / Executor ──> 业务
MCP facade  ──┘
```

- 首批协议方法：`describe` / `invoke`；
- 传输层不进入协议内核：postMessage、MCP、浏览器扩展后续接入；
- 安全边界在后端，页面声明负责语义、精度与可审计性；
- 完整设计见 `docs/SURFACE-01.md`。
