# 生产部署蓝图（Postgres / Redis / SSO）

> 状态：M3.2 蓝图 / M3.3–M3.5 参考适配器。协议和 port 已可用，具体数据库 / 消息 / SSO 仍由企业实现。

这一页回答：`@plingjs/delegation` 和 `@plingjs/surface` 放进真实企业环境时，哪些状态必须持久化，
哪些操作必须原子，哪些地方可以用 Redis，以及两副本上线前要验证什么。

::: tip 先说结论
**Postgres 是事实来源，Redis 是加速器，SSE 是提示，业务后端是最终授权方。**
框架提供 port、handler、客户端和一致性套件；数据库 schema、消息系统、SSO、审计保留策略由企业拥有。
:::

## 参考拓扑

```text
浏览器（业务站同源）
  │  Cookie / JWT / SSO session
  ▼
企业 BFF
  ├─ DelegationIdentity.resolve()
  ├─ createDelegationHandler()
  ├─ createSurface() / invoke
  └─ 审批 challenge / receipt
       │
       ├── Postgres：凭证、outbox、审计、重放副本、审批
       ├── Redis：限流、重放热路径、事件扇出
       └── Outbox worker：Postgres → Redis / NATS → SSE
```

不要让 Redis 成为凭证是否有效的唯一真相。Redis 丢失后，撤销状态和过期判断必须仍能 fail-closed。

## 1. 先实现三个 port

```ts
interface DelegationIdentity {
  resolve(context: { request: Request; setCookie(value: string): void }): Promise<{
    userId: string;
    expiresAt: number;
  } | null>;
}

interface DelegationStore {
  issue(input): IssuedDelegation | Promise<IssuedDelegation>;
  introspect(input): DelegationCredentialView | Promise<DelegationCredentialView>;
  refresh(input): IssuedDelegation | Promise<IssuedDelegation>;
  revoke(input): DelegationCredentialView | Promise<DelegationCredentialView>;
}

interface DelegationEventBus {
  subscribe(userId, listener): () => void;
  publish(event): void | Promise<void>;
  close(): void;
}
```

`publish()` 可以是异步的。handler 会等待它，但把发布失败当作非致命通知失败：凭证状态已经由 store
提交，下一次 introspect 仍会拒绝已撤销凭证。

## 2. Postgres 核心表

最小表结构：

```sql
create table delegation_credentials (
  credential_id text primary key,
  delegation_id text not null,
  session_id text not null,
  user_id text not null,
  agent_id text not null,
  token_hash char(64) not null unique,
  scope text[] not null,
  issued_at bigint not null,
  expires_at bigint not null,
  revoked_at bigint,
  replaced_by text,
  created_at timestamptz not null default now(),
  check (cardinality(scope) > 0),
  check (expires_at > issued_at)
);

create table delegation_outbox (
  event_id bigserial primary key,
  dedupe_key text not null unique,
  user_id text not null,
  payload jsonb not null,
  next_attempt_at timestamptz not null default now(),
  published_at timestamptz,
  attempts integer not null default 0,
  last_error text
);

create table surface_audit (
  audit_id bigserial primary key,
  at timestamptz not null default now(),
  request_id text,
  user_id text,
  agent_id text,
  session_id text,
  capability text,
  record_id text,
  outcome text not null,
  error_code text,
  duration_ms integer,
  approval_id text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists surface_audit_approval_idx
  on surface_audit (approval_id)
  where approval_id is not null;
```

- `token_hash` 只存 SHA-256，不存 bearer token；
- `scope` 去重并保持首次出现顺序；
- 审计只存元数据，不存参数正文、prompt、token、Cookie 或完整敏感值；
- `approval_id` 只存审批 challenge / receipt 的公开关联 id，不存 token 或 hash；
- 多租户可以给 `user_id` 加命名空间，或在企业适配器里增加 `tenant_id`。

## 3. 事务必须写对

### refresh

```text
BEGIN
  SELECT credential FOR UPDATE
  校验未过期、未撤销、userId 匹配
  INSERT 新 credential（同 delegationId / sessionId / expiresAt）
  UPDATE 旧 credential SET revoked_at = now(), replaced_by = 新 id
  INSERT outbox(reason = rotated)
COMMIT
```

### revoke

```text
BEGIN
  SELECT credential FOR UPDATE
  校验未撤销、userId 匹配
  UPDATE credential SET revoked_at = now()
  INSERT outbox(reason = revoked)
COMMIT
```

凭证变化和 outbox 行必须在同一事务里。通知失败可以重试；撤销事实不能回滚。
`dedupe_key` 由 `reason + credentialId` 组成，保证 store 写入后 handler 的 `publish()` 不会重复入队。

可运行的参考适配器在仓库 `cases/053-node-delegation-production-ports`，
包含 Postgres store、outbox 总线、Redis 限流 / 防重放与 PGlite / 真实基础设施测试。

## 4. Redis：限流与重放

限流 key 至少包含 `user / agent / session`，建议再加租户和路由。使用 Lua 保证
`INCR + PEXPIRE` 原子：

```lua
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], tonumber(ARGV[2]) * 2)
end
local ttl = redis.call("PTTL", KEYS[1])
if current > tonumber(ARGV[1]) then
  return { 0, current, ttl }
end
return { 1, current, ttl }
```

重放用一条 `SET NX PX`：

```lua
if redis.call("SET", KEYS[1], "1", "NX", "PX", tonumber(ARGV[1])) then
  return 1
end
return 0
```

key 使用 `sessionId + requestId`。网络自动重试必须生成新的 `request.id`。

Redis 不可用时：

- 写操作默认 fail-closed；
- 读操作是否降级必须显式配置，不能偷偷放行；
- 凭证本身仍由 Postgres 判断；SSE 断开不等于授权放宽。

把这两段能力接到 Surface 时，不需要改协议或业务动作：

```ts
const surface = createSurface({
  registry,
  execute: (id, args) => executor.execute(id, args),
  session: () => verifiedSession,
  rateLimit: {
    maxRequests: 60,
    windowMs: 60_000,
    limiter: redisRateLimiter, // SurfaceRateLimiter.consume(...)
  },
  replay: {
    windowMs: 5 * 60_000,
    guard: redisReplayGuard, // SurfaceReplayGuard.reserve(...)
  },
});
```

适配器只收到已验证会话的稳定绑定；不要在里面接收或记录 token。适配器报错时 Surface 返回
`RATE_LIMIT_UNAVAILABLE` / `REPLAY_GUARD_UNAVAILABLE`，并在 executor 之前拒绝本次调用。

## 5. SSO 与 Cookie

`DelegationIdentity.resolve()` 里接真实登录态：

1. 验证 HttpOnly / Secure Cookie、OIDC session 或 mTLS；
2. 从服务端 session 取 `userId / tenantId / expiresAt`；
3. 永远不要信任请求 body 或客户端 header 里的 `userId`；
4. `agentId` 来自已验证的 Agent 身份，不能由页面自报；
5. 登出、禁用、密码重置要能撤销相关凭证；
6. Cookie 使用 `HttpOnly; Secure; SameSite=Lax`，跨站场景额外处理 CSRF / CORS。

## 6. 审计与审批

- 审计写失败要告警，不能静默；
- `onAuditError(error, event)` 负责把审计写入失败交给日志 / 指标 / 告警；它自身失败也不影响业务结果；
- 高风险动作把审计意图和业务操作 / outbox 放在同一事务；
- 审批 challenge 只能由后端签发；页面只提交草稿；
- receipt 绑定 `requestId / capability / record / argsHash / user / agent / session / expiry`；
- 外部 Agent 没有 approve / confirm 工具，也不能把批准从 A 动作转移到 B 动作。

可运行的落库参考在 `cases/054-node-surface-audit-log`：单个实例内串行写入，所有 SQL 参数化，
只存身份 / 能力 / 记录 / 结果 / 耗时；`metadata` 只保留 protocol、method 与 delegationId。
`audit.flush()` 用于优雅停机和测试。审计表不存 input、响应正文、token、Cookie 或完整敏感值。

高风险操作还需要回答“哪一次真人审批允许了它”。`cases/055-node-approval-audit-link` 的接线是：

```ts
const execute = withApprovalEvidence(
  (id, args) => executor.execute(id, args),
  createPostgresApprovalEvidenceLookup({ sql }),
  { onError: (error, context) => logger.error("approval audit link failed", { error, context }) },
);

const surface = createSurface({
  registry,
  execute,
  session: () => verifiedSession,
  onAudit: audit.sink,
  onAuditError: audit.onError,
});
```

宿主按 `requestId + capability + record + user + agent + session` 查询已消费 challenge，
通过 `SurfaceExecutionResult.approval.id` 交给 Surface；Surface 把公开 id 写入
`surface_audit.approval_id`，并在响应返回前剥离。关联查询失败不改写业务结果，审计仍以
`approval_id = null` 落库，同时进入 `onError`。`approval_challenges_request_idx` 与
`surface_audit_approval_idx` 分别服务正向查询和按审批反查。

## 7. 两副本验收

上线前至少通过：

- [ ] A 签发，B introspect 成功；
- [ ] A 撤销，B 的 SSE 收到事件，B 的下一次调用 fail-closed；
- [ ] 重启后凭证和撤销状态仍在；
- [ ] 并发 refresh 只有一个成功；
- [ ] refresh / revoke 竞争不产生“已撤销又有效”；
- [ ] 两副本共享限流计数；
- [ ] 同一 `request.id` 跨副本只执行一次；
- [ ] SSO 登出后旧凭证不再可用；
- [ ] token 不出现在响应、日志、事件、审计或 DOM；
- [ ] 审计能按 request / user / session 查到，且不含正文；
- [ ] 已消费审批能关联到审计，且响应、日志、事件、审计里都没有审批 token。

## 8. 先跑一致性套件

```ts
import {
  assertDelegationStoreConformance,
  assertDelegationEventBusConformance,
} from "@plingjs/delegation/testing";

await assertDelegationStoreConformance(productionStore, {
  userIdPrefix: `ci-${process.env.CI_RUN_ID}`,
});
await assertDelegationEventBusConformance(productionEvents);
```

它验证 port 契约，不验证数据库落盘、并发事务、真实 SSO 或 Redis 投递，这些仍要单独做集成测试。
完整 API 见[委托凭证参考](/reference/delegation#适配器一致性套件)。

## 9. 边界

这一页不是可直接部署的数据库 SDK。只有在至少两个真实企业复用同一套 Postgres / Redis 适配器后，
才考虑发布独立的可选包，例如 `@plingjs/delegation-postgres`。在此之前，保持核心包轻量。
