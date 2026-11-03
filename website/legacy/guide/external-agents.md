# 外部 Agent 接入（实验）

> 状态：协议内核、本地 MCP 参考桥、**已验证会话的作用域 / 过期 / 撤销**，以及
> **按会话限流 / invoke 防重放 / 元数据审计**已实现；**委托凭证生命周期、撤销广播与多实例方案**见 049 / 050 / 051。
> 真实登录态、生产数据库 / 消息基础设施与后端业务授权仍未收口。
> 不要把本节当作已经完成的安全方案。

::: tip 先分清默认路径和高保证路径
页面内 agent 的常规审批由 [`kind` / `confirm`](/guide/trust) 三档完成，不需要审批后端。
本页的 challenge / receipt 只在「外部 Agent + 服务端核验」时才需要，属于可选高保证档。
:::

## 它解决什么问题

浏览器插件、Codex / Claude 一类本地 Agent、未来的系统级 Agent，都可以通过截图、DOM
或 CDP 操作网页。但企业真正要回答的不是“能不能点到”，而是：

- 这个页面在业务上允许做什么？
- 当前这一行是哪条业务记录？
- 这个动作需要确认吗？会不会删数据？
- 执行完以后，结果真的发生了吗？

Pling Agent Surface 把这些问题变成一份**机器可读的能力契约**。外部 Agent 不再猜选择器，
而是调用页面已经声明、经过同一套执行流水线的业务能力。

## 边界：它不是浏览器自动化

| 层 | 回答的问题 |
| --- | --- |
| CDP / Playwright | 怎么控制浏览器、怎么点到元素 |
| 视觉 Agent | 页面没有语义时，怎么看着截图猜 |
| **Pling Agent Surface** | **企业允许什么、当前状态是什么、结果是否真的发生** |

Pling 不提供 `click(selector)`、`eval(script)` 这类通用逃逸口。外部 Agent 只能调用
`describe()` 返回的能力 id；没声明、没暴露的能力一律拒绝。

## 最小接入

外部能力面与页面内 Agent 共用同一份 registry。先给现有执行器加一层协议投影：

```ts
import { createExecutor, createPolicy } from "@plingjs/core";
import { createSurface, SURFACE_PROTOCOL } from "@plingjs/surface";

const executor = createExecutor({
  registry: pling.registry,
  // 没有确认通道时，声明为需要确认的动作会 fail-closed。
  // 注意：这不会自动拦截所有写操作，安全边界仍要靠 allowlist + 后端授权。
  policy: createPolicy(null),
});

const surface = createSurface({
  registry: pling.registry,
  execute: (id, args) => executor.execute(id, args),
  app: "order-admin",
  expose: ["orders.search", "orders.open", "orders.export"], // 站点上限
  session: () => verifiedSession, // 传输层 / 后端验证后再交进来
  rateLimit: { maxRequests: 60, windowMs: 60_000 }, // 每个会话独立预算
  replay: true, // 同会话重复 invoke request.id → 拒绝
  onAudit: (event) => auditLog.write(event), // 只有元数据，不含参数
  onAuditError: (error, event) => auditAlert.report(error, event), // 审计失败不静默
});
```

`verifiedSession` 至少包含 `agentId / sessionId / userId / expiresAt / scope`。Surface 将
`expose` 与 `session.scope` 取交集；缺失、非法、过期或撤销都直接拒绝。Cookie、JWT 或
委托 token 不能放进这个对象，也不能进入请求 / 响应。

`rateLimit`、`replay`、`onAudit` 都是可选配置。实现采用 fail-closed：超限或重复请求在
executor 之前返回 `RATE_LIMITED` / `REPLAY_DETECTED`，不会产生第二次业务副作用。
防重放不缓存旧响应；网络自动重试必须生成新的 `request.id`。审计回调抛错也不会改变结果；
失败会进入 `onAuditError`，生产环境应显式接日志 / 指标 / 告警。

高风险动作还要把真人审批关联到审计。执行器会收到
`context = { requestId, capability, record, session }`，可按完整绑定找回已消费 challenge，并返回
`approval: { id }`。Surface 只把这个公开 id 写进审计，返回 Agent 前剥离；审批 token 不出现在
响应、审计或聊天。关联失败不改变业务结果，但审计会以 `approval_id = null` 落库并触发告警出口。
参考 `cases/055-node-approval-audit-link`。

外部客户端先问“你有什么”，再调用：

```ts
const description = surface.describe();

const response = await surface.handle({
  protocol: SURFACE_PROTOCOL,
  id: "req-01",
  method: "invoke",
  capability: "orders.open",
  input: { record: "SO-1002" },
});
```

`describe` 返回能力清单和有界上下文：页面身份、区域、记录、状态、反馈与不可用原因。
`invoke` 的 `result` 是现有 executor 的 `ExecResult`：业务失败（例如 `ACTION_NOT_FOUND`）
不会被伪装成协议成功，也不会丢失可行动信息。

长列表默认只返回 8 条带字段记录，但 `recordIds` 覆盖完整活跃列表；需要更多时用
`offset / limit` 或 `record` 精读。重复 `describe` 可传 `capabilities: "changed"`，
能力形状没变时只返回增量。普通 `invoke` 后用 `after` 判断本次变化，不要为了确认同一步
再加载整页。

## 接入时至少做到

1. **两层收敛**：`expose` 是站点上限，`session.scope` 是本次委托上限；不要省略其中任何一层。
2. **显式会话**：只接受已验证的 `SurfaceSession`；凭证不进入协议，过期 / 撤销必须由宿主重新验证。
3. **打开三道闸门**：按会话 `rateLimit`、`replay` 防重放、`onAudit` 落元数据；不要只依赖传输层默认值。
   多副本时给 `rateLimit.limiter` / `replay.guard` 注入共享适配器；适配器故障会 fail-closed。
4. **先只读，再写**：先开放搜索、查看这类能力；写操作要单独挂确认通道与后端授权。
5. **凭证操作只给真人**：签发、轮换、撤销不要声明成 `v-tool`；Agent 不能给自己扩权。
6. **敏感字段走 `sensitive`**：外部 Agent 只该看到代号或掩码，不需要完整值。
7. **后端再授权**：协议与页面都不能替代业务后端的权限校验、限额、审计与原子事务。

## 本地 MCP：从页面到进程外 Agent

真实用户手里的 Codex / Claude 不在浏览器里。案例 042 / 044 用一条只监听 loopback 的桥把它们接进来：

```text
Vue 订单页面
  │  WebSocket（127.0.0.1:5281，Origin + token 校验）
  ▼
本地桥
  │  stdio MCP（JSON-RPC）
  ▼
Codex / Claude
```

页面侧仍然只有一次接线：

```ts
const transport = createWebSocketTransport({
  url: import.meta.env.VITE_PLING_BRIDGE_URL,
  token: import.meta.env.VITE_PLING_BRIDGE_TOKEN,
});

installOrderSurface({
  registry: pling.registry,
  approval: externalApproval,
  transport,
});
```

MCP 只暴露三个工具：

- `pling_surface_describe`：读取能力与有界上下文；
- `pling_surface_invoke`：调用能力；写操作可能返回 `pending_approval`；
- `pling_surface_approval_status`：查询页面处理后的最终结果。

**没有** `approve`、`confirm`、`allow` 工具。Agent 返回 `approved: true` 不构成批准；
批准只能发生在业务页面的确认面板。

审批是两阶段的：

```text
invoke → pending_approval { requestId, description, reviewUrl, canApproveFromAgent: false }
       → 用户回业务页点“允许本次”
       → approval_status → done { response: ExecResult }
```

桥只回传调用方本来就知道的 wire 参数（例如 `{ record: "SO-1001" }`），不会把 executor
还原后的手机号、证件号等真实敏感值送进 Agent。当前 demo 的 token 只是防误连，不是身份认证。
生产传输必须先验证登录态与委托凭证，再构造可信的 `SurfaceSession`；协议层的限流、防重放与
审计是第二道闸门，后端仍要独立做业务授权、分布式限额、审计落库与原子事务。

运行与注册：

```bash
pnpm --filter @plingjs/case-042-vue-order-mcp dev

codex mcp add pling-demo -- \
  node cases/042-vue-order-mcp/mcp-server.mjs

# 不装 Agent 也能验证真实 stdio → WebSocket 闭环
pnpm --filter @plingjs/case-042-vue-order-mcp smoke
```

不要同时手动运行 `mcp-server.mjs` 和让 Codex 启动它；二者会争用同一个 loopback 端口。

## 完整案例：订单后台（042）

`cases/042-vue-order-mcp` 是当前推荐参考实现：

```bash
pnpm --filter @plingjs/case-042-vue-order-mcp dev
```

- 业务页：`http://localhost:5280/demo/`
- MCP server：由 Codex / Claude 通过 `mcp-server.mjs` 以 stdio 拉起

页面用函数式 allowlist 只开放搜索、筛选、排序和审批；删除、编辑、打电话在
`describe()` 里完全不可见。42 行订单的审批动作被折叠成一条
`approve@order(record)`，外部 Agent 用行 id 指定目标。

审批动作声明了 `confirm: true`。外部 Agent 发起审批后，业务页弹出页面侧确认面板：
拒绝返回 `PERMISSION_DENIED`，允许才真的执行。进程外 Agent 没有页面的 Vue 实例、
store 或业务 DOM，只有 MCP 工具。更早的 041 用两个标签页与 `BroadcastChannel`
验证同一套协议，仍可作为基线。案例教程见
`cases/042-vue-order-mcp/docs/TUTORIAL.md`。

::: warning “默认不确认”不是安全边界
页面里的写动作默认可能不需要确认（只有 `kind: "danger"` 或显式 `confirm` 才会问）。
`createPolicy(null)` 只能让“需要确认的动作”失败，不能替你判断某个写操作是否安全。
接外部 Agent 时，默认应只暴露只读能力；开放写操作必须同时有 allowlist、确认通道与后端校验。
:::

## 后端签发的一次性审批回执（044）

042 的确认结果是页面内的布尔值：真人点了按钮，但审批后端无法独立验证这次批准。
043 把“允许本次”升级为一次性 receipt；044 再让审批后端签发 challenge，页面不能自己拼
challengeId，也不能在 grant 时换掉绑定：

```text
Agent invoke
  → MCP 只收到 pending_approval（没有 token）
  → 页面提交 challenge 草稿
  → 后端生成 challengeId / challengeToken，保存完整绑定
  → 用户回业务页面点“允许本次”
  → 页面用 challengeId + challengeToken 请求 /approval/grant
  → 后端返回 opaque token，只保存 token hash
  → 页面用 receipt token + challengeId 请求 /approval/consume
  → 用户 + challenge 关联 + 未过期 + 未消费 → executor 才执行
  → Agent 用 approval_status 查询最终结果
```

回执绑定 `requestId / capability / record / argsHash / userId / agentId / sessionId / expiresAt`，
并且只能消费一次。页面只展示后端签发的 challengeId；challengeToken 与 receipt token
都不会进入 Surface、桥、MCP 或聊天历史。工具清单仍然只有 describe / invoke / status，
没有 approve / confirm / allow。

```bash
pnpm --filter @plingjs/case-044-vue-order-approval-issued dev
pnpm --filter @plingjs/case-044-vue-order-approval-issued smoke
```

- 业务页：`http://localhost:5200/demo/`
- 审批后端：`http://127.0.0.1:5202`
- MCP 桥：`ws://127.0.0.1:5201/surface`

这仍然是参考门禁，不是生产授权：challenge 草稿仍由页面提交，后端还不能独立证明它对应
真实业务动作；用户会话是本地模拟，consume 与真实业务写操作也还没有事务化。生产需要真实登录态、
持久化委托凭证、业务授权 / 限额、审计落库与防重放。完整取舍见
`cases/044-vue-order-approval-issued/docs/TUTORIAL.md`。

## 委托凭证生命周期、撤销广播与多实例（049 / 050 / 051 / 052）

044 回答“用户批准之后怎样拿到一次性回执”；049 回答更前面的一步：**外部 Agent 本身怎样获得一份可验证、可轮换、可撤销的委托身份**。

```text
用户登录态
  → POST /delegation/issue
  → 后端生成 plg_dlg_… token（只返回一次）+ delegationId / sessionId
  → 服务端只保存 token 的 SHA-256 哈希
  → Agent 用 Bearer token 请求 /delegation/introspect
  → 安全视图（不含 token）映射成 SurfaceSession
  → createSurface({ session }) 执行 expose ∩ scope
```

生命周期规则：

- `refresh` 换新 token、旧 token 立即失效，但 `sessionId / delegationId / userId / agentId / scope / expiresAt` 保持不变；
- `revoke` 立即失效，后续 introspect 与 Surface 调用都 fail-closed；
- 凭证签发时绑定当前用户；跨用户 refresh / revoke 返回 `DELEGATION_BINDING_MISMATCH`；
- introspect 不返回 token 或哈希；Surface 响应、审计、聊天里也不应出现 token；
- 凭证控制按钮没有 `v-tool`，页面 Agent 无法签发或撤销自己的权限。

```bash
pnpm --filter @plingjs/case-049-vue-delegation-credentials dev
```

- 业务页：`http://localhost:5206/demo/`
- 凭证后端：`http://127.0.0.1:5207`

050 在 049 上补齐失效传播：页面通过同源 `/delegation/events` 订阅 SSE；`revoke` / `refresh`
会向同一用户广播只含关联 id、原因与时间的 `credential_revoked`，当前页收到自己的凭证事件后
立即把 `SurfaceSession` 标记为 revoked。事件流暂停或断开时，每次 `describe` / `invoke` 前的
`introspect` 仍会拒绝已撤销凭证。

```bash
pnpm --filter @plingjs/case-050-vue-delegation-revocation dev
```

- 业务页：`http://localhost:5208/demo/`
- 凭证后端：`http://localhost:5209`

051 再回答“多实例部署时怎样保持一致”：

```text
页面 5210
  ├─ /delegation-a → 实例 A 5211
  └─ /delegation-b → 实例 B 5212
          └──── 共享 .data ────┘
```

- 凭证文件保存 token 哈希、scope、过期与撤销状态；
- 两个实例用同一 secret 验证签名 Cookie，A 建立的用户会话 B 也认；
- revoke / refresh 写入全局事件日志，另一实例轮询后通过自己的 SSE 广播；
- A 签发、B 调用；A 撤销后 B 的页面立即失效，下一次调用仍由 introspect 兜底。

```bash
pnpm --filter @plingjs/case-051-vue-delegation-multi-instance dev
```

- 业务页：`http://localhost:5210/demo/`
- 凭证实例 A：`http://localhost:5211`
- 凭证实例 B：`http://localhost:5212`

052 把 051 中跨项目稳定的部分提炼成可选集成包 `@plingjs/delegation`：

```text
@plingjs/delegation
  ├─ DelegationStore / DelegationEventBus / DelegationIdentity 契约
  ├─ 内存 store / 内存事件总线
  ├─ SurfaceSession 映射 + 浏览器客户端
  └─ Web Request → Response 的 HTTP / SSE handler

案例 / 企业后端
  ├─ 文件 store（生产换 Postgres / MySQL / Redis）
  ├─ 文件事件日志（生产换 Redis Pub/Sub / NATS / outbox）
  └─ 签名 Cookie（生产换 SSO / session service）
```

```ts
const handler = createDelegationHandler({ store, events, identity });
const response = await handler.handle(request);
```

包只依赖 Web 标准和 `@plingjs/surface`，不依赖 Vue、数据库、消息队列或企业登录。Node、Bun、Deno
和 Serverless 各自只写一层很薄的 `Request` / `Response` 适配。

企业替换数据库或事件总线后，先跑 `@plingjs/delegation/testing` 的 store / event bus 一致性套件。
它验证安全视图、scope 去重、轮换、跨用户绑定、撤销 / 过期与事件隔离；不替代落盘哈希检查、并发
事务、真实 SSO 或跨副本投递测试。详情见[委托凭证参考](/reference/delegation#适配器一致性套件)。
生产数据库、outbox、Redis 限流 / 重放、SSO 与两副本验收见
[生产部署蓝图](/guide/production-deployment)。

```bash
pnpm --filter @plingjs/case-052-vue-delegation-package dev
```

- 业务页：`http://localhost:5213/demo/`
- 凭证实例 A：`http://localhost:5214`
- 凭证实例 B：`http://localhost:5215`

049 / 050 / 051 / 052 都是参考实现，不是身份服务成品：用户 Cookie 是 demo，文件存储与轮询日志
只用于验证多实例语义，且没有真实租户 / 业务授权。生产必须替换成数据库事务、Redis/NATS/outbox、
真实 SSO 与审计落库。包 API 见[委托凭证参考](/reference/delegation)；完整教程与已知限制见
`cases/052-vue-delegation-package/docs/TUTORIAL.md`；
`cases/051-vue-delegation-multi-instance/docs/TUTORIAL.md`；
`cases/050-vue-delegation-revocation/docs/TUTORIAL.md`；
`cases/049-vue-delegation-credentials/docs/TUTORIAL.md`。

## 现在还没有什么

- 已有会话身份、显式 scope、过期与撤销检查、按会话限流、invoke 防重放与元数据审计；049 / 050 / 051
  提供凭证生命周期、SSE 广播与双实例参考，052 提供可选集成包；但还没有真实登录态、生产数据库 /
  消息基础设施与跨站点部署。
- 044 已有后端签发 challenge 与一次性 receipt 参考闭环，但还没有真实用户 / Agent 认证、
  业务动作授权与原子业务事务。
- 没有多页面 / 多用户路由：当前桥只服务一个页面连接。
- 限流与防重放状态在单个 Surface 实例内，不是跨实例共享存储；多副本部署仍需网关的分布式限流与审计。
- 没有增量观察与人工接力协议：`observe / handoff / attach / detach` 尚未实现。
- 没有跨站点发现：一个页面实例只描述自己已经声明的能力。

因此当前只适合做**同一页面、受控环境**下的外部 Agent 验证与基准，不是公开标准。

## 下一步

- 参数与错误码见[参考：Agent Surface](/reference/surface)。
- 完整的安全模型、信任边界与分阶段路线见仓库内 `docs/SURFACE-01.md`。
