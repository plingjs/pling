# Agent Surface（`@plingjs/surface`）

把页面已经声明的能力投影给外部 Agent 的协议内核。它不启动浏览器、不解析 DOM、
不调用模型，也不复制权限逻辑。

> 实验 API。当前协议版本为 `pling.surface/0.1`，只实现 `describe / invoke`。

## 安装

```bash
pnpm add @plingjs/surface @plingjs/core
```

## `createSurface(options)`

```ts
import { createSurface } from "@plingjs/surface";

const surface = createSurface({
  registry,
  execute: (id, args) => executor.execute(id, args),
  app: "todo",
  expose: ["todo.view", "todo.add"],
});
```

| 选项 | 类型 | 说明 |
| --- | --- | --- |
| `registry` | `Registry` | 与页面内 Agent 共用的能力注册表 |
| `execute` | `(id, argsJson?, context?) => Promise<SurfaceExecutionResult>` | 执行入口；应指向现有 executor。`context` 含 `requestId / capability / record / session`，用于审批等宿主侧关联 |
| `app` | `string` | 可选，应用或站点标识 |
| `expose` | `readonly string[] \| ((id: string) => boolean)` | 站点级能力上限。数组可写精确 id 或折叠模板（如 `approve@order`）；省略 = 当前全部能力 |
| `session` | `SurfaceSession \| (() => SurfaceSession \| null \| undefined)` | 已验证的 Agent 会话；getter 会在每次 `describe / handle` 时重新读取。提供后缺失 / 非法 / 过期 / 撤销都会 fail-closed |
| `recordLimit` | `number` | `describe` 默认返回多少条带字段记录，默认 `8`；`recordIds` 始终覆盖完整活跃列表 |
| `maxRecordLimit` | `number` | 单次 `describe` 的硬上限，默认 `100`，防止外部客户端把响应撑爆 |
| `rateLimit` | `{ maxRequests; windowMs; limiter?: SurfaceRateLimiter }` | 按已验证会话隔离的滑动窗口限流；统计所有 `handle` 请求。省略 = 不限流；可注入 Redis 等共享适配器 |
| `replay` | `boolean \| { windowMs?: number; guard?: SurfaceReplayGuard }` | `invoke` 的 `request.id` 防重放；默认关闭，窗口默认 5 分钟；可注入共享守卫 |
| `onAudit` | `(event: SurfaceAuditEvent) => void \| Promise<void>` | 只接收关联与结果元数据的审计出口；参数真值不会进入事件 |
| `onAuditError` | `(error: unknown, event: SurfaceAuditEvent) => void \| Promise<void>` | 审计回调同步抛错或异步 reject 时通知宿主；用于日志 / 指标 / 告警 |

返回：

| 成员 | 类型 | 说明 |
| --- | --- | --- |
| `protocol` | `"pling.surface/0.1"` | 协议版本 |
| `describe()` | `SurfaceDescription` | 每次调用重新读取 registry 快照；配置会话后，无效会话会抛 `SurfaceSessionError` |
| `handle(request)` | `Promise<SurfaceResponse>` | 协议入口；未知输入 fail-closed，不抛异常 |

## 受保护会话

身份验证属于传输层 / 后端，不属于协议内核。宿主先验证 Cookie、JWT 或短期委托凭证，
再把验证后的身份、有效期与能力范围交给 Surface；**token 本身不进入 `describe / invoke`**。

```ts
// 由传输层 / 后端构造；不要直接相信客户端传来的同名字段
const verifiedSession = {
  agentId: "codex",
  sessionId: "delegation-7f3a",
  userId: "user-42",
  expiresAt: Date.now() + 10 * 60_000,
  scope: ["orders.search", "orders.open"], // 本次委托上限
  delegationId: "audit-123", // 可选，便于审计关联
};

const surface = createSurface({
  registry,
  execute: (id, args) => executor.execute(id, args),
  expose: ["orders.search", "orders.open", "approve@order"], // 站点上限
  session: () => verifiedSession, // 每次调用重新读取，过期 / 撤销立刻生效
});
```

最终可见能力是 `expose ∩ session.scope`：

- `scope` 必须显式给出，空数组表示这次委托什么都不允许；
- 数组 scope 支持折叠模板 id（如 `approve@order`），用来授权这一族行内动作；
- 任一字段缺失 / 非法 → `SESSION_INVALID`；getter 返回空 → `SESSION_REQUIRED`；
- `expiresAt <= now` → `SESSION_EXPIRED`；`revokedAt <= now` → `SESSION_REVOKED`；
- 拒绝发生在 executor 之前，不会产生业务副作用；
- 会话 id、用户、scope 或有效期变化都会重置增量能力缓存，避免跨授权状态复用。

`session.scope` 不是业务授权本身。金额上限、租户权限、频率限制、真实审计与原子写操作
仍必须由业务后端执行；Surface 只负责把违反会话范围的调用挡在协议边界。

完整的本地凭证生命周期参考见 `cases/049-vue-delegation-credentials`：后端签发短期
opaque token、只保存哈希，`introspect` 返回安全视图，`refresh` 轮换 token 但保持同一
`sessionId`，`revoke` 后立即 fail-closed。`cases/050-vue-delegation-revocation` 进一步用
按用户隔离的 SSE 广播撤销 / 轮换事件；事件只含关联 id、原因与时间，并在每次调用前保留
`introspect` 兜底。`cases/051-vue-delegation-multi-instance` 用两个独立进程演示共享凭证文件、
签名会话与跨进程事件日志，验证 A 撤销后 B 同时失效。页面只把安全视图映射成 `SurfaceSession`；
token 不进入 Surface 请求、响应、事件或审计。`cases/052-vue-delegation-package` 再把稳定契约、
浏览器客户端与 Web HTTP/SSE handler 提炼为可选包 [`@plingjs/delegation`](/reference/delegation)。
`@plingjs/surface` 本身仍然不实现身份服务、凭证存储或事件传输。

## 限流、防重放与审计

```ts
const surface = createSurface({
  registry,
  execute: (id, args) => executor.execute(id, args),
  expose: ["orders.search", "approve@order"],
  session: () => verifiedSession,
  rateLimit: { maxRequests: 60, windowMs: 60_000 },
  replay: { windowMs: 5 * 60_000 },
  onAudit: (event) => auditLog.write(event),
});
```

### `rateLimit`

- 滑动窗口内允许 `maxRequests` 次 `handle`；`describe` 与 `invoke` 都计数。
- 桶键是 `agentId + sessionId + userId`，不同会话互不挤占。
- 超限返回 `RATE_LIMITED`，并带建议等待时间 `error.retryAfterMs`；不会调用 executor。
- 默认实现只在当前进程内生效；多副本部署必须注入 `limiter` 使用 Redis 等共享计数。
- 限流适配器抛错或返回非法值时返回 `RATE_LIMIT_UNAVAILABLE`，同样在 executor 之前拒绝。
- 直接调用 `surface.describe()` 不走网络入口，因此不占限流额度。

### `replay`

- 只保护有副作用的 `invoke`。同一会话内重复使用一个 `request.id` 返回 `REPLAY_DETECTED`。
- 检查发生在 executor 之前，并发重放也只会执行一次。
- 不缓存旧响应。网络自动重试必须生成新的 `request.id`；这是“拒绝重放”，不是幂等缓存。
- 不同会话可以复用同一个 id；token 刷新但 `agentId / sessionId / userId` 不变时仍算同一会话。
- 多副本部署必须注入 `guard`；`reserve()` 要用 `SET NX PX` / `INSERT ... ON CONFLICT` 等原子操作。
- 守卫抛错时返回 `REPLAY_GUARD_UNAVAILABLE`，不会执行 `invoke`。

### 分布式闸门

两个 port 都只接收已验证会话的稳定绑定，不接收原始 token、Cookie 或 scope：

```ts
import type { SurfaceRateLimiter, SurfaceReplayGuard } from "@plingjs/surface";

const limiter: SurfaceRateLimiter = {
  async consume({ session, maxRequests, windowMs, now }) {
    // key 至少包含 user / agent / session；具体存储由企业实现
    return redisRateLimit({ session, maxRequests, windowMs, now });
  },
};

const guard: SurfaceReplayGuard = {
  async reserve({ session, requestId, windowMs }) {
    // 必须原子地占用 (session, requestId)：第一次 true，重复 false
    return redisReplayReserve({ session, requestId, windowMs });
  },
};

const surface = createSurface({
  registry,
  execute: (id, args) => executor.execute(id, args),
  session: () => verifiedSession,
  rateLimit: { maxRequests: 60, windowMs: 60_000, limiter },
  replay: { windowMs: 5 * 60_000, guard },
});
```

适配器故障默认 fail-closed。Redis 不可用时，写操作不应为了“可用性”而跳过限流或防重放。

### `onAudit`

审计事件只包含：

```ts
interface SurfaceAuditEvent {
  protocol: "pling.surface/0.1";
  at: string;
  requestId: string;
  method: "describe" | "invoke" | "unknown";
  agentId?: string;
  sessionId?: string;
  userId?: string;
  delegationId?: string;
  approvalId?: string;
  capability?: string;
  record?: string;
  outcome: "completed" | "business_error" | "denied" | "failed";
  code?: string;
  durationMs: number;
}
```

不含请求参数、响应正文、Cookie、JWT 或委托凭证。审计回调抛错或 Promise 失败不会改变
业务结果；配置 `onAuditError` 后，宿主会收到原始错误与同一个事件，便于记录日志、指标
或告警。`onAuditError` 自身失败也不会外溢。省略它时仍保持失败不阻塞业务的兼容行为，
但生产环境不应让审计静默丢失。需要参数级证据时，应在业务后端按合规规则单独记录。

`approvalId` 只允许审批 challenge / receipt 的公开关联 id，不允许 challengeToken、receipt
token 或任何 hash。它由宿主的 `execute` 通过 `SurfaceExecutionResult.approval` 提供，
Surface 只负责写入审计并从协议响应中剥离。

### 审批证据与审计关联

```ts
interface SurfaceExecutionContext {
  requestId: string;
  capability: string;
  record?: string;
  session: { agentId: string; sessionId: string; userId: string } | null;
}

interface SurfaceApprovalEvidence {
  id: string;
}

type SurfaceExecutionResult = ExecResult & { approval?: SurfaceApprovalEvidence };
```

宿主可以在执行完成后，按 `requestId + capability + record + session` 找回已消费的审批记录：

```ts
const surface = createSurface({
  registry,
  execute: async (id, argsJson, context) => {
    const result = await executor.execute(id, argsJson);
    const approvalId = await approvals.findConsumedId(context);
    return approvalId ? { ...result, approval: { id: approvalId } } : result;
  },
  onAudit: (event) => auditLog.write(event), // event.approvalId
});
```

- `approval` 只是审计证据，不参与权限判断；真正授权仍由现有 executor / 业务后端负责。
- Surface 在返回 `SurfaceResponse` 前移除 `approval`，Agent 看不到审批 id。
- 查询失败不应把已经完成的业务改写成失败；应返回原结果、让审计以 `approval_id = null` 落库，
  并把错误交给宿主的日志 / 指标 / 告警。
- 参考实现见 `cases/055-node-approval-audit-link`。

## `describe`

请求：

```ts
{
  protocol: "pling.surface/0.1",
  id: "req-01",
  method: "describe",
  // 可选；省略 = 默认记录窗口
  input: {
    record: ["t1", "t2"], // 精读指定记录，不能与 offset / limit 同用
    // offset: 0,
    // limit: 20,
    capabilities: "changed" // full（默认）| changed
  }
}
```

长列表默认只返回一页记录（8 条），但 `context.recordIds` 仍包含当前活跃区域里的全部
可引用 id，行内动作也不会因为字段窗口而被裁掉。需要更多字段时用 `offset / limit` 翻页，
或按 `record` 精读。

`capabilities: "changed"` 是给有会话记忆的 Agent 的省 token 选项：能力形状与上次相同则
`capabilities` 返回空数组，并给出 `capabilitiesUnchanged: true` 与 `capabilitiesTotal`；
新增 / 删除能力时会自动恢复完整清单。首次连接或用无状态调用时应使用默认的 `full`。

成功结果：

```ts
interface SurfaceDescription {
  protocol: "pling.surface/0.1";
  app?: string;
  capabilities: SurfaceCapability[];
  capabilitiesUnchanged?: true;
  capabilitiesTotal?: number;
  context: SurfaceContext;
}
```

### `SurfaceCapability`

```ts
interface SurfaceCapability {
  id: string;
  description: string;
  inputSchema: JsonSchema;
  effect: "read" | "write" | "destructive";
  /** 省略 = none */
  approval?: "none" | "ask" | "always";
  fidelity: "high" | "auto" | "low";
  source: "declared" | "derived";
  scopePath?: string[];
  handoff?: { reason: string };
  flowSteps?: number;
  offscreen?: true;
  record?: {
    param: "record";
    /** 这一模板覆盖多少条可引用记录 */
    total: number;
    /** 其中多少条当前不在视口；省略 = 0 */
    offscreen?: number;
  };
}
```

`effect` 与 `approval` 使用协议语义，不直接泄漏 core 的内部枚举：
`danger → destructive`，`ask-always → always`。
`approval` 省略表示 `none`，即不需要额外确认；`ask / always` 必须显式返回。

### 审批回执类型

外部写操作的批准可以通过宿主自己的审批后端升级成一次性 receipt。协议包只提供
传输无关的绑定类型，不规定 HTTP、Cookie 或 token 传输：

```ts
interface SurfaceApprovalBinding {
  challengeId: string;
  requestId: string;
  capability: string;
  record: string | null;
  argsHash: string;
  userId: string;
  agentId: string;
  sessionId: string;
  expiresAt: number;
}

interface SurfaceApprovalChallenge extends SurfaceApprovalBinding {
  description: string;
  args: Record<string, unknown>;
  canApproveFromAgent: false;
}
```

推荐由宿主审批后端签发 challenge：页面只提交草稿，后端生成 `challengeId` /
`challengeToken`、用当前用户会话覆盖 `userId`、限制 TTL 并保存完整绑定。用户在审批面板点
“允许本次”后，页面只凭 challenge 凭证 `grant` 一个 opaque token，再立即 `consume`；
只有消费成功才放行 executor。grant / consume 不应再接受页面重新提交的绑定。后端应只保存
token hash，并保证 challenge 与 receipt 都只能使用一次。

**token 不属于 Surface 协议类型**，不能进入 `describe / invoke` 响应、桥消息、
MCP 工具结果或 Agent 上下文。案例 044 是后端签发 challenge 的完整参考实现。

### 行内动作折叠

列表里同类行内动作（例如 42 行的 `approve@order:SO-1001`）不会铺成 42 条能力。
`describe` 返回一条模板：

```ts
{
  id: "approve@order",
  description: "审批通过订单 {record}",
  record: { param: "record", total: 42, offscreen: 6 },
}
```

`record.param` 本身就是必填的协议参数名，因此不会在每个 `inputSchema` 里重复一份
`record`；`inputSchema` 只描述该动作自己的额外参数。例如给客户打电话仍有 `phone`，
编辑备注仍有 `text`。

调用时用 `input.record` 指定记录：

```ts
await surface.handle({
  protocol: "pling.surface/0.1",
  id: "req-03",
  method: "invoke",
  capability: "approve@order",
  input: { record: "SO-1001" },
});
```

Surface 会校验 record 属于当前可引用集合，拼回真实动作 id，并在交给 executor 前
移除协议参数 `record`。目标在视口外时，现有 executor 仍会先滚动、等待落定、复查可见性。

### `SurfaceContext`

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

它是有界业务视图，不是 DOM，也不是整个 Pinia / Vuex store。
`recordsTotal` 等总数必须保留，不能让调用方把截断误认为全量。

## `invoke`

请求：

```ts
{
  protocol: "pling.surface/0.1",
  id: "req-02",
  method: "invoke",
  capability: "todo.add",
  input: { text: "买牛奶" }
}
```

成功响应：

```ts
{
  protocol: "pling.surface/0.1",
  id: "req-02",
  ok: true,
  result: { /* ExecResult */ },
  after: {
    // 本次新出现的能力；已经告诉过的不重复返回
    capabilities: [/* SurfaceCapability[]，最多 8 条 */],
    capabilitiesOmitted: 0,
    // 本次新增 / 修改后的记录；最多 12 条
    records: [/* SurfaceRecord[] */],
    recordsOmitted: 0,
    // 只有状态视图确实变化时才出现
    state: { query: "", status: "pending" }
  }
}
```

`result` 只包含 `ExecResult`。即使宿主执行器返回了 `approval` 证据，它也不会出现在响应的
`result` 或 `after` 中；审批 id 只进入 `onAudit`。

`changed` 是动作执行前后的差异证据；`after` 是下一步可直接使用的增量观察。普通的
“调用成功，再 describe 一次确认”应改为一句话调用后用 `after` 判断，避免重复加载整页。
`after` 只在确有增量时出现。

协议失败：

```ts
{
  protocol: "pling.surface/0.1",
  id: "req-02",
  ok: false,
  error: { code: "CAPABILITY_NOT_EXPOSED", message: "…" }
}
```

**协议错误与业务执行错误是两层**：

- 包络不合法、版本不兼容、方法未知、能力未暴露 → `ok: false`；
- 动作不存在、不可用、权限拒绝、期望失败 → `ok: true`，由 `result` 里的 `ExecResult` 表达。

## 错误码

| 码 | 含义 |
| --- | --- |
| `INVALID_REQUEST` | 请求不是对象、缺少 id / protocol、`invoke.input` 不是对象 |
| `PROTOCOL_VERSION_UNSUPPORTED` | 协议版本不兼容 |
| `METHOD_NOT_SUPPORTED` | 方法未实现 |
| `CAPABILITY_NOT_EXPOSED` | 能力不在本次会话的 allowlist 中 |
| `RATE_LIMITED` | 本会话超出限流窗口；`error.retryAfterMs` 给出建议等待时间 |
| `RATE_LIMIT_UNAVAILABLE` | 限流适配器不可用或返回非法结果；已 fail-closed |
| `REPLAY_DETECTED` | 同一会话重复使用了已经执行过的 `request.id` |
| `REPLAY_GUARD_UNAVAILABLE` | 防重放适配器不可用或返回非法结果；已 fail-closed |
| `INTERNAL_ERROR` | 执行入口抛异常；已 fail-closed |
| `SESSION_REQUIRED` | 部署要求会话，但 getter 没有返回已验证会话 |
| `SESSION_INVALID` | 会话缺字段、过期时间非法或 scope 不合法 |
| `SESSION_EXPIRED` | 会话已超过 `expiresAt` |
| `SESSION_REVOKED` | 会话已到达 `revokedAt` |

业务错误码沿用 `@plingjs/core` 的 `ActionErrorCode`。

## 安全边界

- **没有通用 DOM 逃逸口**：没有 `click(selector)`、`eval(script)`。
- **没有第二套权限**：`invoke` 必须走现有 executor，确认、人工接力、期望与证据照旧。
- **没有静默失败**：未暴露能力在协议层被拒绝；未知能力由 executor 返回结构化业务错误。
- **身份由宿主验证**：Surface 只接收已验证的 `agentId / sessionId / userId / scope`；不解析凭证、不回传凭证。
- **会话范围与站点上限取交集**：`session.scope` 不能突破 `expose`，过期 / 撤销后立即拒绝。
- **限流按会话隔离**：开启 `rateLimit` 后，超限在 executor 之前拒绝；不同会话不共享预算。多副本要注入共享 `limiter`。
- **防重放不是幂等缓存**：同会话重复 `invoke` 的 `request.id` 会被拒绝，旧响应不会被复用。
- **审计不含业务参数**：只记身份、能力、record、结果、错误码与耗时，避免敏感值二次落盘。
- **审批证据只进审计**：审批公开 id 不出现在 Surface 响应、桥消息或 Agent 上下文；审批 token 永不进入审计。
- **传输在内核之外**：postMessage、MCP facade、浏览器扩展复用协议内核，而不是各自实现语义。
- **没有内置的写操作闸门**：`createPolicy(null)` 只拒绝声明为需要确认的动作；它不会自动把所有写操作变成需要确认。

接入第三方时始终显式配置 `expose`，并优先只开放只读能力。开放写操作时，确认通道与后端授权缺一不可。

## 传输与 MCP

`@plingjs/surface` 只处理能力投影和协议包络，不包含 WebSocket / stdio。
需要让进程外 Agent 接入时，在宿主侧实现一条传输，再把它映射到 `describe / invoke`。

案例 042 的做法：

```text
页面 registry + executor
  → WebSocket（仅 127.0.0.1，Origin + token）
  → 本地桥
  → stdio MCP
  → Codex / Claude
```

MCP facade 暴露三个工具：

| 工具 | 作用 |
| --- | --- |
| `pling_surface_describe` | 读取能力清单与有界上下文 |
| `pling_surface_invoke` | 调用能力；可能返回 `pending_approval` |
| `pling_surface_approval_status` | 查询页面确认后的最终 `done` 结果 |

协议层没有“批准工具”。`pending_approval` 只表示请求已送达页面；
用户回到业务页面完成确认后，最终结果才会通过 status 返回。
桥与 MCP 只应回传调用方已经知道的 wire 参数或脱敏值，不能把 executor 还原后的
敏感真值带出页面。

本地 demo 的 token 不是身份认证；生产环境仍需要 Agent 身份、短期委托凭证、
后端授权、限流与审计。凭证签发 / introspect / 轮换 / 撤销的参考实现见
`cases/049-vue-delegation-credentials`。

## 参考案例

`cases/041-vue-order-surface` 演示两个标签页的最小闭环；`cases/042-vue-order-mcp`
演示真实进程外 Agent 的 loopback WebSocket + stdio MCP 闭环；`cases/043-vue-order-approval`
加入用户会话与一次性审批 receipt；`cases/044-vue-order-approval-issued` 进一步让审批后端
签发 challenge 并保管绑定；`cases/049-vue-delegation-credentials` 演示委托凭证生命周期；
`cases/050-vue-delegation-revocation` 演示撤销 / 轮换的 SSE 广播与断流兜底；
`cases/051-vue-delegation-multi-instance` 演示共享持久化、签名会话与跨进程广播；
`cases/052-vue-delegation-package` 演示如何只用 `@plingjs/delegation` + 三个企业适配器完成同一闭环。
运行：

```bash
pnpm --filter @plingjs/case-042-vue-order-mcp dev
pnpm --filter @plingjs/case-042-vue-order-mcp smoke

pnpm --filter @plingjs/case-043-vue-order-approval dev
pnpm --filter @plingjs/case-043-vue-order-approval smoke

pnpm --filter @plingjs/case-044-vue-order-approval-issued dev
pnpm --filter @plingjs/case-044-vue-order-approval-issued smoke
```
