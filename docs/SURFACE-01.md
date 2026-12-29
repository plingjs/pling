# Pling Agent Surface：第三方 Agent 接入架构与协议（v0.1）

> 状态：设计基线（2026-10-21）
> 定位：Pling 下一阶段的总纲。后续协议、包、案例与文档都以此文为准；实现可以分步，原则不漂移。

## 0. 一句话

**让 Web 应用成为 Agent 能力提供方，而不是被浏览器自动化猜测的目标。**

页面用一套可发现、可授权、可审计的契约，把自己的业务能力开放给任意 Agent：
企业自己的助手、用户自己的 Codex / Claude、未来的操作系统级 Agent。Agent 运行时可以换，
业务能力与风险边界不换。

## 1. 核心判断

### 1.1 不是“第三方 Agent 取代页面 Agent”

正确的结构是 **Agent runtime 与页面能力解耦**：

```text
企业页面助手（可选客户端）
第三方 Agent（可选客户端）
操作系统级 Agent（未来客户端）
            │
            ▼
      Pling Agent Surface
      capability / context / control
            │
            ▼
      企业业务系统与后端
```

页面里的 `<AgentDock>` 只是参考客户端，不再是唯一入口。同一套 `v-tool`、`v-record`、
`v-scope`、状态视图和权限声明，同时服务内部与外部 Agent。

### 1.2 不是再造浏览器自动化

CDP、Playwright、视觉模型解决“怎么操作一个像素界面”；Pling 解决“这个界面在业务上能做什么”。

它们不是同一层：

| 层 | 代表 | 回答的问题 |
| --- | --- | --- |
| 浏览器控制 | CDP | 怎么控制这个 Chromium |
| 自动化执行 | Playwright | 怎么稳定点到一个元素 |
| 视觉兜底 | vision agent | 页面没有语义时怎么猜 |
| **能力契约** | **Pling Agent Surface** | **企业允许什么、当前状态是什么、结果是否真的发生** |

Pling 不排斥 CDP 或视觉兜底；它让 Agent 在接入企业时不必依赖猜测。

### 1.3 不是先做“世界标准”

标准不是设计出来的，是被采用出来的。顺序必须是：

```text
单站点桥 → 多 Agent 互操作 → 基准测试 → 开放规范 0.1 → 治理与认证
```

在至少两个外部 Agent、一个真实业务站点稳定跑通之前，不做宏大标准组织动作。

## 2. 三个平面

### 2.1 Capability Plane：能做什么

只暴露业务能力，不暴露通用 DOM 操作。

能力必须具备：

- 稳定 id 与版本；
- 人话说明；
- JSON Schema 输入；
- 风险级别（read / write / destructive）；
- 确认策略（none / ask / always）；
- 可逆性、幂等性（后续版本强制）；
- 可见范围与保真度；
- 是否人工接力、是否复合流程。

**永远不提供** `click(selector)`、`eval(script)`、`executeScript` 这类通用逃逸口。

### 2.2 Context Plane：现在是什么

Agent 需要的是有界的业务视图，不是整个 DOM，也不是整个 store。

- 页面身份：路由、标题、业务对象；
- 区域树：页头 / 主区 / 工具栏 / 列表 / 弹窗；
- 有界记录：当前可见行、字段、状态；
- 可引用记录 id：长列表里仍可按 id 引用；
- 状态视图：筛选、分页、统计；
- 页面反馈：校验错误、toast、状态提示；
- 敏感字段：只给代号或掩码；
- 变更证据：执行前后真的发生了什么。

原则：**默认最小、按需增量、超限明说。**

### 2.3 Control Plane：谁可以做

这是商用能力的真正门槛：

- 用户身份；
- Agent 身份与版本；
- 租户与来源；
- 授权范围；
- 确认与人工接力；
- 频率、金额、数量限制；
- 审计、撤销、断开；
- 企业级 Agent 策略。

页面能力声明不是权限本身。**最终权限必须在业务后端落地。**

## 3. 信任模型

### 3.1 两类身份，四个主体

一次外部 Agent 操作至少涉及：

```text
用户（自然人 / 企业账号）
Agent（厂商、版本、实例）
应用（origin、租户、页面会话）
业务后端（最终授权与执行者）
```

Agent 身份不能等同于用户身份。审计必须同时记录“谁授权”和“谁执行”。

### 3.2 Cookie / JWT 不进入 Agent 上下文

- 浏览器会话留在浏览器；
- 外部 Agent 不读取 Cookie、JWT、完整敏感字段；
- 页面桥只转发声明过的能力调用；
- 高危操作使用短期、限定作用域、绑定会话与 Agent 的委托凭证；
- 凭证可撤销、可过期、可审计。

### 3.3 第三方 Agent 有 CDP 时怎么办

必须承认：拥有 CDP 的 Agent 可以绕过页面桥直接点击 UI。

所以安全边界不能只放在页面里：

- 页面声明负责“更准、更省、更可审计”；
- 后端委托凭证负责“高危动作是否真的被授权”；
- 原始 DOM 点击仍然受登录、风控、金额限制、人工确认约束。

不承诺“页面能阻止一切自动化”，只承诺“企业授权的动作有可验证的契约”。

### 3.4 页面数据不等于指令

用户评论、商品描述、工单正文、附件文本都可能包含 Prompt Injection。

- 能力描述只能来自企业声明，不能来自 UGC；
- 页面内容必须标记为数据；
- 外部 Agent 必须区分“应用告诉我的能力”和“页面里有人写的文字”；
- 敏感值出站前 token 化或脱敏。

### 3.5 法律上得到的是什么

协议不会自动给予法律豁免。它提供的是：

- 企业明确开放的范围；
- 用户明确的授权动作；
- 最小权限；
- 可撤销；
- 可审计的调用链。

这会让授权事实更清楚、举证成本更低，但高风险业务仍需要合同、身份验证、留痕与人工复核。

### 3.6 审批证据只进审计

高风险动作的调用链必须能回答“哪一次真人审批允许了它”，但审批凭证不能回到 Agent：

- 审批 challenge / receipt 由企业审批后端签发、绑定并一次性消费；
- 宿主执行器按 `requestId + capability + record + user + agent + session` 找回已消费记录；
- 只有公开 `approvalId` 可以进入 `SurfaceAuditEvent`；
- challengeToken、receipt token 与任何 hash 永远不进入协议响应、审计、日志或事件；
- Surface 在返回 Agent 前剥离执行结果里的审批证据；
- 审批关联查询失败是审计增强失败，不是业务失败；高风险审计的 `approval_id = null` 必须告警 / 复核。

协议不判断审批是否有效，更不提供批准工具。它只保证“业务授权”和“审计证据”是两条边界清晰的链路。

## 4. 协议最小闭环

第一版协议名：`pling.surface/0.1`。传输无关，可跑在 postMessage、MCP、扩展消息或未来浏览器提案上。

### 4.1 已实现的最小方法

```text
describe  返回页面身份、能力清单、上下文与限制
invoke    调用一个已暴露的能力
```

第一版刻意只做这两个方法。先证明“外部 Agent 用企业能力比点页面更准”，再扩展。

### 4.2 后续方法

```text
attach    绑定 Agent 身份、用户、标签页与会话
observe   增量读取页面变化 / 状态变化
handoff   请求用户确认或人工完成
detach    断开、撤销委托、清理会话
```

这些方法在传输层和安全模型稳定后再进入 0.1 正式规范。

### 4.3 请求包络

```ts
{
  protocol: "pling.surface/0.1",
  id: "req_01",
  method: "describe",
  input: {
    // 可选；默认只回 8 条带字段记录，recordIds 仍覆盖整页
    limit: 8,
    // capabilities: "changed"  // 有会话记忆时省掉未变化的能力清单
  }
}
```

```ts
{
  protocol: "pling.surface/0.1",
  id: "req_02",
  method: "invoke",
  capability: "todo.add",
  input: { text: "买牛奶" }
}
```

### 4.4 响应包络

成功：

```ts
{
  protocol: "pling.surface/0.1",
  id: "req_02",
  ok: true,
  result: { /* 执行回执 */ },
  after: {
    capabilities: [/* 仅本次新出现的能力 */],
    records: [/* 新增 / 修改后的记录 */],
    state: {/* 只有状态确有变化时出现 */}
  }
}
```

失败：

```ts
{
  protocol: "pling.surface/0.1",
  id: "req_02",
  ok: false,
  error: { code: "CAPABILITY_NOT_EXPOSED", message: "…" }
}
```

执行失败仍然通过核心的 `ExecResult` 返回（动作不存在、不可用、权限拒绝、期望失败等），
协议错误与业务执行错误不混为一谈。

`after` 是增量观察，不是又一份整页快照：Agent 完成一步后应先用它判断结果，避免为了
“确认成功”重复 `describe`。能力增量只在能力形状变化时返回完整清单；筛选改变行数、
滚动改变可见性这类动态数字由 `context` 表达，不触发能力重发。

### 4.5 能力描述

```ts
interface SurfaceCapability {
  id: string;
  description: string;
  inputSchema?: JsonSchema; // 只描述动作额外参数
  effect: "read" | "write" | "destructive";
  approval?: "none" | "ask" | "always"; // 省略 = none
  fidelity: "high" | "auto" | "low";
  source: "declared" | "derived";
  scopePath?: string[];
  handoff?: { reason: string };
  flowSteps?: number;
  offscreen?: true;
  record?: { param: "record"; total: number; offscreen?: number };
}
```

命名使用协议语义，不直接泄漏框架内部字段：

- `danger` → `destructive`；
- `ask-always` → `always`；
- 作用域展示为 `scopePath`。

折叠动作的目标参数由 `record.param` 统一表达，不在每个 `inputSchema` 里重复；
模板说明使用 `{record}` 占位，不能带某一行的小名，否则筛选一变就会误导 Agent。

### 4.6 上下文描述

```ts
interface SurfaceContext {
  page?: PageView;
  regions: ScopeInfo[];
  records: RecordView[];
  recordWindow?: { offset: number; limit: number; returned: number; total: number; next?: number };
  recordIds: string[];
  recordIdsTotal: number;
  state: Record<string, unknown>;
  feedback: FeedbackView[];
  unavailable: UnavailableView[];
  recordsTotal: number;
  feedbackTotal: number;
  unavailableTotal: number;
}
```

必须保留“总数 / 已展示数”的差异，不能静默截断。

### 4.7 协议错误码

| 码 | 含义 |
| --- | --- |
| `INVALID_REQUEST` | 包络不合法 |
| `PROTOCOL_VERSION_UNSUPPORTED` | 协议版本不兼容 |
| `METHOD_NOT_SUPPORTED` | 方法未实现 |
| `CAPABILITY_NOT_EXPOSED` | 能力不在本次会话的暴露范围 |
| `RATE_LIMITED` | 本会话超出限流窗口；`error.retryAfterMs` 给出建议等待时间 |
| `RATE_LIMIT_UNAVAILABLE` | 自定义限流适配器不可用；已 fail-closed |
| `REPLAY_DETECTED` | 同一会话重复使用了已经执行过的 `request.id` |
| `REPLAY_GUARD_UNAVAILABLE` | 自定义防重放适配器不可用；已 fail-closed |
| `INTERNAL_ERROR` | 框架内部异常，已 fail-closed |

业务执行错误沿用 `@plingjs/core` 的 `ActionErrorCode`。

## 5. 与 MCP / WebMCP 的关系

不要重复造传输层。

- **MCP**：外部 Agent 的工具调用入口。Pling 的 MCP facade 只映射 0.1 已实现的 `describe / invoke`；`observe / handoff` 尚未进入 0.1，facade 不能自行补出。
- **WebMCP / 浏览器侧提案**：跟踪其发现机制；成熟后作为候选传输，不提前绑定。
- **Pling Agent Surface**：页面业务语义、上下文和策略 profile。它回答 MCP 不知道的事：这块页面是什么、哪些行可引用、哪些操作需要本人完成、结果是否真的发生。

一句话：**MCP 是管道，Pling 是业务契约。**

## 6. 经济模型

### 6.1 Token 转移是真的，但不是唯一价值

用户 Agent 承担推理成本，企业不必为每个访客的每轮推理付费。但企业仍承担：

- 页面服务；
- 桥接与会话；
- 审计与限流；
- 后端授权；
- 高风险人工环节。

真正的价值排序：

1. 成功率与可恢复性；
2. 安全与可审计；
3. 接入成本；
4. token 与延迟；
5. 新入口与转化。

### 6.2 必须用基准说话

同一批任务，对比：

- 原始 CDP / Playwright；
- 视觉 Agent；
- 纯 DOM 转文本；
- Pling Surface。

记录：成功率、token、动作数、延迟、人工接管率、越权尝试、重复提交。

没有基准，不做“节省 90% token”这类营销承诺。

## 7. 产品与商业边界

### 7.1 开源什么

- 协议规范；
- 类型与参考实现；
- Vue / React / 原生适配器；
- 一致性测试套件；
- 基准任务集。

### 7.2 可以商业化什么

- 企业控制平面；
- Agent 身份与策略；
- 审计与合规报表；
- 私有化部署；
- 高级观测与评测；
- 认证与支持。

协议开放，控制平面收费。不要靠锁协议收费。

### 7.3 企业必须能说“不”

- 只读 / 可写 / 可交易分级；
- Agent 厂商白名单；
- 能力白名单；
- 用户群体限制；
- 金额与频率上限；
- 必须走企业 UI 的步骤；
- 一键断开所有外部 Agent。

## 8. 分阶段路线

### 阶段 1：协议内核（已完成）

- 固化本文；
- 新增 `@plingjs/surface`；
- 从现有 registry 生成能力描述；
- 通过 executor 调用能力；
- 测试协议包络、暴露范围、执行透传与 fail-closed；
- 不做传输层，不发布标准。

### 阶段 2：单站点外部 Agent 桥（进行中）

- 在 Todo 或订单案例上接一个本地桥；
- 外部脚本或 MCP Agent 调用 `describe / invoke`；
- 先只读，再开放一个需要确认的写操作；
- 记录 token、步数、成功率；
- 与 CDP / Playwright 做同任务对照。

基准的任务集、对照组、指标与通过门槛已明确在 `docs/BENCH-01.md`；在 G0–G2
验收完成前，不把单站点闭环称为“可上线方案”或“公开标准”。

**当前进展（案例 041 / 042 / 043 / 044）**：

- 041 用两个标签页与 `BroadcastChannel` 验证了 `describe / invoke`、allowlist、行内折叠
  与页面侧真人确认；
- 042 把外部客户端换成真正的进程外 Agent：页面经仅监听 `127.0.0.1` 的 WebSocket
  连本地桥，桥以 stdio MCP 暴露 `describe / invoke / approval_status` 三个工具；
- 写操作先返回 `pending_approval`（含 `reviewUrl`，且 `canApproveFromAgent: false`），
  用户回业务页面确认后才由 executor 继续执行；MCP 没有代批准工具；
- 桥只回传调用方已知的 wire 参数，不把 executor 还原后的敏感真值送进 Agent；
- 单条消息有上限，Origin + token 校验，页面断开 / 被替换时未完成请求明确失败；
- 043 把页面本地确认升级为一次性审批回执：用户会话向后端 `grant` opaque token，
  页面立即 `consume`，绑定 request / capability / record / argsHash / user / agent / session / expiry；
  后端只保存 token hash，重复消费、过期或任一绑定字段变化都 fail-closed。
- 044 把 challenge 的签发权移到后端：页面只提交草稿，后端生成 challengeId / challengeToken、
  保存完整绑定并限制 TTL；grant 只接受 challengeId + challengeToken，consume 只接受 receipt token +
  challengeId。页面无法在签发后替换绑定或伪造 challenge；两个 token 都不进入 Surface / 桥 / MCP。
- 协议内核已支持已验证 `SurfaceSession`：身份、显式 scope、过期与撤销在每次
  `describe / invoke` 前检查；最终能力取站点 `expose` 与 `session.scope` 的交集。
  Gateway 对折叠 capability（如 `delete` + `input.record`）按具体记录动作 id 与 Agent scope 比对，
  不扩展 scope、不改写请求；页面仍按当前投影解析具体记录并重新校验权限及确认。
  token / Cookie 不进入协议，跨会话或授权状态变化会重置增量能力缓存。
- 协议内核已支持按会话滑动窗口限流、`invoke` 的 `request.id` 防重放与元数据审计：
  超限 / 重放在 executor 之前拒绝；审计事件不含输入参数、响应正文或凭证。审计写入失败
  通过 `onAuditError(error, event)` 上报，不改变协议结果，也不让失败静默消失。
- 049 提供委托凭证生命周期的参考实现：后端签发短期 opaque token 并只存哈希，
  introspect 返回安全视图；refresh 轮换 token 但保持 sessionId，revoke / 过期 / 跨用户
  全部 fail-closed。页面只把安全视图交给 `SurfaceSession`，原始 token 不进入协议、审计或 UI。
- 050 在 049 上增加按用户隔离的 SSE 失效广播：revoke / refresh 发布只含关联 id 的
  `credential_revoked`；事件流正常时页面立即失效，断流时下一次调用前 introspect 兜底。
  广播不是授权来源，也不替代后端复核。
- 051 提供多实例参考方案：两个独立进程共享凭证文件、签名 Cookie 与事件日志；
  A 签发、B 调用，A 撤销后 B 的 SSE 与下一次调用同时 fail-closed。文件存储与轮询总线
  仅用于验证契约，生产必须替换成数据库事务、Redis/NATS/outbox 与真实 SSO。
- 052 把稳定契约与传输语义提炼为可选集成包 `@plingjs/delegation`：`DelegationStore` /
  `DelegationEventBus` / `DelegationIdentity` 三个 port、内存适配器、`SurfaceSession` 映射、
  浏览器客户端与 Web 标准 HTTP / SSE handler。数据库、消息系统、SSO 与业务授权仍由企业实现；
  包同时提供 `@plingjs/delegation/testing` 的 store / event bus 适配器一致性套件，052 的文件
  store 已经接入；跨副本投递与真实身份仍由独立集成测试证明。案例双实例继续验证包化后的
  fail-closed。
- M3.2 生产适配蓝图把 Postgres、outbox、Redis 限流 / 重放、SSO、审计与审批的职责写清楚：
  Postgres 是事实来源，Redis 是加速器，SSE 只是提示；`DelegationEventBus.publish()` 支持异步，
  handler 等待发布但不因通知失败回滚已提交的撤销。
- 054 / 055 把审计从“可写”推进到“可关联”：`surface_audit` 只存身份、能力、结果与公开
  `approvalId`；审批证据从执行结果进入审计后被剥离，Agent 看不到审批 id，审批 token 不落库。
- `@plingjs/surface-gateway` 把参考传输收敛成可安装的 Node 包：页面会话、一次性配对、
  Agent token、MCP `describe / invoke / approval_status`、scope 收缩、TTL、撤销与审计。
  默认只监听 loopback，公开 Demo 的会话创建按 Origin 和客户端限流，页面过期会撤销其 Agent；
  内存存储、单一管理凭证和单实例限流仍是参考边界，生产需替换为持久化与分布式实现。

传输实现留在独立包与案例，不进入协议内核。当前限流与重放窗口在单个 Surface 实例内，不是跨副本共享状态。
044 已让后端签发并保管 challenge，但草稿仍由页面提交，
后端还不能独立证明它等于真实业务动作；也没有真实用户 / Agent 认证、原子业务事务、多用户隔离、
生产数据库、跨副本消息基础设施、分布式限流与审计落库。049 / 050 是单进程参考，051 用本地文件
与轮询演示多实例语义，052 提取了可复用包，但都不是生产身份服务。跨站点接入与 CDP / Playwright
基准同样尚未完成。因此 044 / 049 / 050 / 051 / 052 都还不能称为可上线的
第三方接入方案。

**默认路径的边界**：044 是外部 Agent 的高保证档，不是所有项目接入 Pling 的前置条件。
页面内 agent 的常规审批使用 `none` / `ask` / `ask-always` 三档本地确认即可（案例 045）；
只有需要服务端证明批准过程时才引入 challenge / receipt。职责划分见 `docs/TRUST-01.md`。

### 阶段 3：多 Agent 互操作

- Codex / Claude / 企业自建 Agent 至少两类客户端；
- `attach / observe / handoff / detach`；
- 会话身份、委托凭证、审计；
- 发布一致性测试。

### 阶段 4：开放规范

- 0.1 草案；
- 多语言 SDK；
- 兼容性矩阵；
- 安全评审；
- 治理与版本策略。

## 9. 非目标

- 不做视觉兜底；
- 不做通用 DOM 选择器 API；
- 不做后端数据库直连；
- 不取代 MCP；
- 不在阶段 1 做远程服务器与 OAuth；
- 不在阶段 1 支持任意第三方网站发现；
- 不为“所有 App / 移动端”提前设计抽象。

克制不是少做，而是**晚一点做对**。

## 10. 当前实现决策

| 决策 | 结论 | 理由 |
| --- | --- | --- |
| 包名 | `@plingjs/surface` | Agent Surface 是协议语义层，不绑定传输 |
| 协议版本 | `pling.surface/0.1` | 可演进、可拒绝不兼容版本 |
| 首批方法 | `describe` / `invoke` | 先证明能力发现与执行，不先做会话治理 |
| 执行入口 | 注入现有 executor | 权限、确认、人工接力、期望、证据不重写 |
| 暴露范围 | 可选 allowlist | 默认全暴露；接第三方时必须显式收敛 |
| 类型位置 | 协议自有 wire types | 不让外部实现依赖 core 内部结构 |
| 认证 | 不做在协议内核 | 交给桥 / 后端委托凭证层 |
| 传输 | 不做在协议内核 | postMessage / MCP / 扩展共用同一语义；042 的 WebSocket 桥只作参考实现 |
| 审批回传 | 只回传 pending 与最终结果，不提供批准工具 | 批准权留在业务页面，避免 Agent 自批 |
| 审批审计关联 | `approval.id` 只写审计，响应前剥离 | 保留可追责证据，同时不扩大 Agent 可见面 |

## 11. 开发纪律

1. **一个能力只声明一次**：外部 Agent 与页面 Agent 共用同一份 registry。
2. **不复制权限逻辑**：一律走 executor。
3. **不做逃逸口**：没有通用 click / eval。
4. **先有基准，再谈标准**：每次能力扩张都要能证明收益。
5. **先有真实客户端，再有公开规范**：不为想象中的客户端设计。
6. **协议保持小**：新增方法必须能解释它解决了哪个现有方法解决不了的问题。
7. **默认 fail-closed**：未知版本、未知方法、未暴露能力、内部异常全部拒绝。
8. **外部文档最终只写一份**：稳定后进入 `website/reference/surface-protocol.md`，不在多个地方复制正文。

## 12. 成功标准

阶段 1：

- 任意实现者能只看类型与文档，写出一个 `describe / invoke` 客户端；
- 同一能力在页面 Agent 与外部 Agent 下执行结果一致；
- 未暴露能力无法通过 surface 调用；
- 所有业务执行错误保留可行动信息。

阶段 2：

- 同一任务比 CDP / Playwright 基线成功率更高、步数更少；
- 外部 Agent 不需要截图、不需要猜选择器；
- 至少一个写操作经过确认并留下审计；
- 断开桥后页面能力与页面 Agent 不受影响。

长期：

- 第三方实现可以只依赖公开协议接入；
- 企业可以按能力、Agent、用户群体精细开放；
- 页面 Agent 成为可替换客户端，而不是业务架构的中心。
