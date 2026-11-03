# PRODUCTION-01 · 委托凭证与 Surface 生产适配蓝图

> 日期：2026-10-22
> 阶段：M3.2 蓝图 / M3.3–M3.5 参考实现
> 范围：`@plingjs/delegation` + `@plingjs/surface` 的企业侧参考架构

## 1. 这份文档回答什么

052 已经证明：委托凭证协议、浏览器客户端、Web HTTP / SSE handler 和企业适配器可以分离。
但“企业怎么把它放到生产”还没有一份可执行的答案。

这份蓝图只回答四件事：

1. 哪些状态必须持久化，谁是事实来源；
2. 哪些操作必须在同一个数据库事务里完成；
3. 哪些东西可以放在 Redis，以及 Redis 坏了怎么办；
4. 两副本、真实 SSO、审计落库、分布式限流 / 重放如何验收。

它**不是**一份可直接发布的数据库 SDK，也不把 Postgres、Redis 或 SSO 依赖塞进
`@plingjs/delegation`。企业实现 port，框架提供协议、客户端、handler 和一致性套件。

## 2. 参考拓扑

```text
浏览器（业务站同源）
  │  用户 Cookie / JWT / SSO session
  ▼
企业 BFF / API 网关
  ├─ 验证身份 → DelegationIdentity.resolve()
  ├─ 委托凭证 → createDelegationHandler()
  ├─ Surface 协议 → createSurface() / invoke
  ├─ 审批 challenge / receipt
  └─ 审计元数据
       │
       ├── Postgres（事实来源）
       │     delegation_credentials
       │     delegation_outbox
       │     surface_audit
       │     surface_replay_keys（可选）
       │     approval_challenges / approval_receipts（可选）
       │
       ├── Redis（加速器）
       │     分布式限流
       │     低延迟重放窗口
       │     Pub/Sub / Streams 扇出
       │
       └── Outbox Worker
             从 Postgres 取未发布事件 → Redis / NATS → SSE
```

推荐默认：

- **Postgres 是事实来源**：凭证、撤销状态、审计、审批回执都以数据库为准；
- **Redis 是加速器**：限流、重放和事件扇出可以放 Redis，但不能成为唯一授权依据；
- **SSE 是提示**：断流、重复、乱序都不能放宽权限；每次 Surface 调用前仍可 introspect；
- **BFF 同源**：浏览器 Cookie 不跨域，委托 token 不进入 DOM；
- **一个 handler**：Node / Bun / Deno / Serverless 只做 `Request → Response` 适配。

## 3. 状态模型

参考 DDL 见 [`docs/production/postgres-schema.sql`](./production/postgres-schema.sql)。

### 3.1 `delegation_credentials`

一行代表一个短期、可撤销的委托凭证。

必须满足：

- `token_hash` 唯一，只存 SHA-256 十六进制，不存 bearer token；
- 绑定 `user_id / agent_id / session_id / delegation_id / scope / expires_at`；
- `revoked_at` 一旦写入不能被清空；
- `refresh` 产生新 `credential_id`，但复用 `delegation_id / session_id / expires_at`；
- `replaced_by` 指向轮换后的新凭证，便于审计；
- `scope` 去重并保持首次出现顺序，空 scope 拒绝。

索引至少覆盖：

- `token_hash` 唯一索引（introspect 主路径）；
- `(user_id, delegation_id)`（按用户撤销 / 审计）；
- `session_id`（会话关联）；
- `expires_at` 的部分索引（清理过期凭证）。

### 3.2 `delegation_outbox`

同一事务内写入的待发布事件。事件内容只允许：

```json
{
  "type": "credential_revoked",
  "reason": "revoked",
  "at": 1760000000000,
  "credentialId": "dcr_…",
  "delegationId": "del_…",
  "sessionId": "ses_…",
  "userId": "user-42",
  "agentId": "codex",
  "replacedBy": "dcr_…"
}
```

禁止出现 token、token hash、Cookie、业务参数或页面正文。

worker 用 `FOR UPDATE SKIP LOCKED` 领取未发布行，发布成功后写 `published_at`，失败则递增
`attempts`、记录 `last_error`、按退避时间重试。消费端按 `event_id` 幂等。

参考实现 [`cases/053-node-delegation-production-ports`](../cases/053-node-delegation-production-ports/README.md)
给 outbox 增加唯一 `dedupe_key = reason + credentialId`：store 在凭证事务内写一次，handler 的
`publish()` 再用同一个 key `on conflict do nothing`，因此同一次撤销 / 轮换不会重复入队。该案例的
outbox 总线为**每个实例维护本地 event_id 游标**，让 A、B 都能收到事件；大规模部署仍建议把 worker
输出接到 Redis / NATS / Kafka，而不是让每个实例直接扫全表。

### 3.3 `surface_audit`

只存操作元数据，不存输入参数、响应正文、token、Cookie 或完整敏感值。

建议字段：`request_id / user_id / agent_id / session_id / capability / record_id / outcome /
error_code / duration_ms / approval_id / metadata`。高价值审计可以按月份分区或异步导出到
不可变存储。

`approval_id` 只存审批 challenge / receipt 的**公开关联 id**，不存 challenge token、receipt
token 或任何 hash。需要按审批反查操作时，为 `surface_audit (approval_id)` 建部分索引；高风险
审计中 `approval_id = null` 应进入告警与人工复核。

### 3.4 限流、重放、审批

- 限流和重放优先用 Redis；SQL 表只作为降级或审计副本；
- `surface_replay_keys` 用 `(session_id, request_id)` 主键，TTL 与协议窗口一致；
- 审批 challenge / receipt 必须由后端签发；页面只能提交草稿，不能自己生成 challengeId；
- 回执绑定 `requestId / capability / record / argsHash / userId / agentId / sessionId / expiresAt`，
  只能消费一次。

## 4. 事务语义

### 4.1 签发

```text
身份验证
  → 生成 token + token hash
  → INSERT credential
  → 返回 token 一次
```

签发不广播事件。token 只在响应中出现一次，不写日志、不写审计正文。

### 4.2 轮换

```text
BEGIN
  SELECT credential FOR UPDATE WHERE token_hash = ?
  校验未撤销、未过期、userId 匹配
  INSERT 新 credential（同 delegationId / sessionId / expiresAt）
  UPDATE 旧 credential SET revoked_at = now(), replaced_by = 新 credentialId
  INSERT outbox(reason = rotated, old → new)
COMMIT
```

新凭证插入和旧凭证撤销必须原子；否则可能出现两个有效 token，或旧 token 先失效但新 token 没写成功。

### 4.3 撤销

```text
BEGIN
  SELECT credential FOR UPDATE WHERE token_hash = ?
  校验未撤销、userId 匹配
  UPDATE credential SET revoked_at = now()
  INSERT outbox(reason = revoked)
COMMIT
```

`revoked_at` 是授权事实；事件发布失败不能让已经提交的撤销回滚。`introspect` 永远以数据库为准。

### 4.4 查询

`introspect` 只读。默认不要缓存“有效”结果；如必须缓存，TTL 必须很短，且撤销路径要主动失效。
缓存不可用时，直接读数据库，不能把缓存 miss 解释为拒绝。

## 5. 事件与 SSE

`DelegationEventBus.publish()` 允许同步或异步。HTTP handler 会等待它，但把发布失败视为非致命：

- 凭证状态已经由 store 提交；
- outbox worker 负责重试；
- SSE 断流时下一次 `introspect` 仍会 fail-closed；
- 事件重复是允许的，浏览器按 `credentialId` 幂等处理。

推荐职责：

| 层 | 职责 |
| --- | --- |
| `DelegationStore` | 同一数据库事务写凭证变化 + outbox 行 |
| Outbox worker | 领取、发布、重试、标记已发布 |
| `DelegationEventBus` | 唤醒 / 扇出到 Redis、NATS、Kafka 或进程内订阅者 |
| SSE handler | 按 userId 订阅；发送 `ready` / `ping` / `credential_revoked` |
| 浏览器 | 收到事件后立即标记 revoked；调用前仍可 introspect |

事件可以延迟，但授权不能延迟到“事件到达才生效”。这就是 store 是事实来源的原因。

## 6. 分布式限流与重放

### 6.1 限流

参考 Lua 脚本见 [`docs/production/redis-rate-limit.lua`](./production/redis-rate-limit.lua)。

- key 至少包含 `user / agent / session`，建议再加租户和路由；
- 固定窗口或滑动窗口都可以，但必须在文档里写明；
- `RATE_LIMITED` 返回 `retryAfterMs`；
- Redis 不可用时，写操作默认 fail-closed；读操作是否降级必须显式配置；
- 限流不是业务额度。金额、数量、频率等业务限制仍由业务后端判断。

Surface 侧对应 `rateLimit.limiter`（`SurfaceRateLimiter`）。默认实现是实例内滑动窗口；多副本
必须注入共享适配器。适配器只拿到已验证会话的稳定绑定（`agentId / sessionId / userId`）、
窗口参数与服务端时间，不接触 token、Cookie 或 scope。适配器故障返回
`RATE_LIMIT_UNAVAILABLE`，在 executor 之前 fail-closed。

### 6.2 防重放

参考 Lua 脚本见 [`docs/production/redis-replay.lua`](./production/redis-replay.lua)。

- key = `session_id + request_id`；
- 只有 `invoke` 需要重放保护；
- `SET NX PX` 原子占位，重复返回 `REPLAY_DETECTED`；
- 网络自动重试必须生成新的 `request.id`；
- Redis 不可用时，写操作 fail-closed。

Surface 侧对应 `replay.guard`（`SurfaceReplayGuard`）。`reserve()` 必须原子占用
`(session, requestId)`；第一次返回 `true`，窗口内重复返回 `false`。适配器故障返回
`REPLAY_GUARD_UNAVAILABLE`，同样不会执行 `invoke`。

## 7. 身份与 SSO

`DelegationIdentity.resolve()` 是企业接入点，推荐流程：

1. BFF 验证 HttpOnly / Secure Cookie、OIDC session 或 mTLS；
2. 从服务端 session 取得 `userId / tenantId / expiresAt`；
3. 不从请求 body 或客户端 header 直接信任 `userId`；
4. `agentId` 来自已验证的 Agent 身份或本次委托请求，不能由页面自报；
5. 登出、禁用、密码重置、权限变更要能撤销相关会话 / 凭证；
6. Cookie 设置 `HttpOnly; Secure; SameSite=Lax`；跨站场景要额外的 CSRF / CORS 设计。

`createDelegationHandler()` 只认识验证后的用户视图，不解析企业的 SSO token。

## 8. 审计与审批

### 8.1 审计

- 审计写入失败不能静默；至少记录到错误日志并告警；
- `@plingjs/surface` 通过 `onAuditError(error, event)` 上报失败；回调自身失败也不影响业务结果；
- 高风险操作应在业务事务 / outbox 中落审计意图，再异步导出；
- 审计查询要能按 `userId / agentId / sessionId / capability / requestId` 定位；
- 默认不记录 prompt、回复正文、表单值、完整手机号 / 证件号；
- 需要证据时记录哈希、record id、字段名和脱敏值，而不是原文。

参考实现 [`cases/054-node-surface-audit-log`](../cases/054-node-surface-audit-log/README.md) 把
`SurfaceAuditEvent` 参数化写入 `surface_audit`：单实例串行排队、`flush()` 支持优雅停机，写入失败
交给 `onAuditError`。`metadata` 只允许协议字段（protocol / method / delegationId），不承载业务参数。

### 8.2 审批

- 页面只提交 challenge 草稿；
- 后端生成 `challengeId / challengeToken` 并保存完整绑定；
- 用户在业务页面确认后，后端 grant 一次性 receipt；
- consume 必须在事务里检查未消费、未过期、绑定未变；
- 外部 Agent 没有任何 approve / confirm / allow 工具；
- 页面不能通过修改请求参数把批准从 A 动作转移到 B 动作。

### 8.3 审批与审计关联

审计要回答“哪一次真人审批允许了这次高风险操作”，但审批凭证不能回到 Agent 手里：

```text
Agent invoke(requestId)
  → executor 走现有 policy / 审批
  → 用户 grant + consume challenge
  → executor 执行真实动作
  → 宿主按完整绑定找回已消费 challenge
  → SurfaceExecutionResult.approval.id
  → surface_audit.approval_id
  → 返回 Agent 前剥离 approval 字段
```

参考实现 [`cases/055-node-approval-audit-link`](../cases/055-node-approval-audit-link/README.md)
使用以下绑定，避免只按 `requestId` 误把审批 A 关联到操作 B：

```sql
select challenge_id
from approval_challenges
where request_id = $1
  and capability = $2
  and record_id is not distinct from $3
  and user_id = $4
  and agent_id = $5
  and session_id = $6
  and consumed_at is not null;
```

`approval_challenges_request_idx` 负责 request 入口查询，`surface_audit_approval_idx` 负责按审批
反查审计。`challenge_id` 进入审计，`challengeToken` / receipt token / hash 永远不进入 Surface
响应、审计、日志或事件。审计表当前只有一个 `approval_id`；复合流程多次审批需要后续增加
`approval_ids` 或独立关联表。

关联查询是审批证据增强，不是业务授权本身。查询失败时：

- 不改写 executor 结果，避免把已经发生的业务副作用伪装成失败；
- 审计仍写入，`approval_id = null`；
- 错误进入日志 / 告警出口，而不是静默吞掉；
- 企业必须对高风险动作的 `approval_id = null` 做复核。

## 9. 故障矩阵

| 故障 | 凭证 / Surface | 页面体验 | 处理 |
| --- | --- | --- | --- |
| Postgres 不可用 | 所有签发、introspect、撤销 fail-closed | 明确错误，不假装成功 | 告警；恢复后重新验证 |
| Redis 不可用 | 限流 / 重放默认 fail-closed；凭证仍由 Postgres 判断 | SSE 可能断开 | 写操作拒绝；读操作按显式策略降级 |
| Outbox 积压 | 授权不受影响 | SSE 延迟 | worker 告警、重试、限速 |
| SSE 断开 | 不影响授权 | 页面不能立即变色 | 下一次调用前 introspect |
| 事件重复 | 不影响授权 | 可能重复提示 | 按 credentialId 幂等 |
| 时钟偏移 | 以服务端 / 数据库时间为准 | 可能提前或延后过期 | 统一 NTP；不要信任客户端时间 |
| 两个副本同时 refresh | 只有一个事务成功 | 另一个返回明确错误 | `FOR UPDATE` + 唯一索引 |
| 旧 token 重放 | introspect 返回 REVOKED | 明确失败 | 不复活已撤销凭证 |

## 10. 验收清单

先跑 `@plingjs/delegation/testing`，再做以下生产级集成测试：

- [ ] A 实例签发，B 实例 introspect 成功；
- [ ] A 撤销，B 的 SSE 收到事件，B 的下一次调用 fail-closed；
- [ ] 重启后凭证与撤销状态仍在；
- [ ] 并发 refresh 只有一个成功，旧 token 不复活；
- [ ] refresh 与 revoke 竞争时不产生“已撤销又有效”的中间态；
- [ ] Redis 重启后限流 / 重放窗口按策略恢复或 fail-closed；
- [ ] 两副本共享限流计数，不会各自放行满额；
- [ ] 同一 `request.id` 跨副本只执行一次；
- [ ] 审计可按 request / user / session 查到，且不含 token / 参数正文；
- [ ] 已消费审批可按 `requestId + capability + record + identity` 关联到审计，审批 token 不出现在审计；
- [ ] SSO 登出 / 会话撤销后，旧凭证不再可用；
- [ ] 所有响应、日志、事件、审计中都不出现 bearer token；
- [ ] 页面只有凭证控制台能签发 / 撤销，Agent 没有这两个动作。

## 11. 迁移与上线

建议顺序：

1. 先接真实身份，保持只读能力；
2. 接 Postgres store 和 outbox，先不开写能力；
3. 接 Redis 限流 / 重放，做两副本测试；
4. 接审计落库和告警；
5. 再开放写动作，并逐个增加 allowlist / scope；
6. 最后接审批 challenge / receipt，把高风险动作切到高保证档。

每一步都可以用 feature flag 回滚；不要在同一次发布里同时更换身份、存储、消息和审批。

## 12. 包与企业的边界

| 归 `@plingjs/delegation` / `@plingjs/surface` | 归企业 |
| --- | --- |
| port 契约、内存适配器、Web handler、浏览器客户端 | Postgres schema / migration / 事务 |
| `SurfaceSession` 映射、错误码、事件白名单 | Redis / NATS / Kafka / outbox worker |
| 一致性套件、协议测试向量 | OIDC / SAML / session service |
| 限流 / 重放 / 审计的类型边界 | 业务额度、租户规则、审计保留策略 |
| 审批 challenge / receipt 的类型契约 | 审批后端、业务事务、人工流程 |

只有在至少两个真实企业复用同一套 Postgres / Redis 适配器后，才考虑把它们发布成独立可选包
（例如 `@plingjs/delegation-postgres`）。现在先把它们留在参考实现和文档里；
`cases/053-node-delegation-production-ports` 提供可运行的 Postgres / Redis 参考适配器与测试。

## 13. 仍需决定

- 生产限流默认固定窗口还是滑动窗口；
- Redis 不可用时，读请求是否允许显式降级；
- 是否把审批后端从 044 提炼成 `@plingjs/approval`；
- 审计是同步落库还是 outbox 异步落库；
- 多租户字段放在 `user_id` 命名空间，还是扩展 port 增加 `tenantId`。

这些决定必须由真实部署反馈，不提前把核心包做重。
