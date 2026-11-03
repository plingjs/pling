# 生产委托适配器：以 Postgres 与 Redis 为例

> 场景：以 Postgres 与 Redis 演示生产环境的委托适配器。
>
> 框架只提供 port 与协议；数据库、Redis 与 SSO 由企业拥有。

## 1. 介绍

`@plingjs/delegation` 和 `@plingjs/surface` 已经定义了稳定边界：

```text
DelegationStore       凭证签发、introspect、轮换、撤销
DelegationEventBus    按用户广播撤销 / 轮换
SurfaceRateLimiter    多副本共享限流
SurfaceReplayGuard    多副本原子防重放
```

这个案例回答：这些 port 接到真实基础设施时，事务、outbox、Redis 原子性和两副本行为应该如何验证。

结论先写在这里：

- **Postgres 是事实来源**：凭证状态和 outbox 必须同事务提交；
- **Redis 是加速器**：限流 / 重放可以共享，但丢了不能放宽授权；
- **SSE 是提示**：事件延迟、重复或断流都不影响下一次 `introspect` 的 fail-closed；
- **适配器故障默认拒绝**，不为了可用性跳过闸门。

## 2. 快速开始

默认测试使用 PGlite，进程内执行真实 Postgres SQL，不需要 Docker：

```bash
pnpm --filter @plingjs/case-053-node-delegation-production-ports test
```

需要真实 `pg` / `ioredis` 时：

```bash
docker compose -f cases/053-node-delegation-production-ports/compose.yaml up -d
PLING_TEST_POSTGRES_URL=postgres://pling:pling@127.0.0.1:55432/pling \
PLING_TEST_REDIS_URL=redis://127.0.0.1:56379 \
pnpm --filter @plingjs/case-053-node-delegation-production-ports test:integration
```

没有环境变量时，真实集成测试会显示 `skipped`，不会把连接失败伪装成通过。

## 3. Postgres store

先构造一个最小 SQL 客户端：

```ts
import pg from "pg";
import { createPgSqlClient } from "./lib/postgres-client";
import { createPostgresDelegationStore } from "./lib/postgres-store";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const sql = createPgSqlClient(pool);
const store = createPostgresDelegationStore({ sql, ttlMs: 10 * 60_000 });
```

把它交给现有 handler：

```ts
const handler = createDelegationHandler({ store, events, identity });
```

### 3.1 签发

```text
生成 opaque token
→ SHA-256(token) 写 token_hash
→ 绑定 userId / agentId / sessionId / scope / expiresAt
→ 只把 token 返回一次
```

数据库里没有 bearer token，审计和日志也不写 token。

### 3.2 轮换

`refresh()` 在一个事务里：

1. `select ... for update` 锁住旧凭证；
2. 校验未撤销、未过期、`userId` 匹配；
3. 插入新凭证，保持 `delegationId / sessionId / expiresAt`；
4. 旧凭证写 `revoked_at` 与 `replaced_by`；
5. 写 `delegation_outbox`。

并发 refresh 时只有一个事务能成功；另一个看到 `revoked_at` 后返回 `DELEGATION_REVOKED`。

### 3.3 撤销

撤销同样在一个事务里更新凭证并写 outbox。如果 outbox 写入失败，整个事务回滚，凭证仍然有效。
这比“凭证已撤销但事件系统以为成功”更安全，也避免页面和数据库状态分叉。

## 4. Outbox 与事件总线

`delegation_outbox` 新增唯一列 `dedupe_key`：

```sql
dedupe_key text not null unique
```

key 由 `reason + credentialId` 组成。store 与 handler 的 `publish()` 使用同一 key：

- store 已在事务里写入：publish 的 `on conflict do nothing` 不产生第二条；
- store 没写（例如别的实现）：publish 也会补写一条，保持 port 可用。

参考事件总线为每个实例维护自己的 `event_id` 游标：

```ts
const bus = createPostgresOutboxEventBus({ sql, pollMs: 50 });
await bus.ready();
bus.subscribe(userId, (event) => sse.send(event));
```

`publish()` 写入 / 去重 outbox 后立即 `flush()`；SSE 订阅者只收到白名单字段。

### 4.1 为什么不是共享 `published_at` 游标

本参考要让 A、B 两个实例都收到同一条事件。如果第一个消费者把全局 `published_at` 标记掉，
另一个实例可能看不到。因此参考实现用“每实例游标 + 各自投递”。

大规模生产建议把 outbox worker 的输出接到 Redis Pub/Sub / NATS / Kafka，再由每个实例订阅。
这样仍然保留 Postgres 的授权事实，不把消息系统当授权来源。

## 5. Redis 限流与防重放

```ts
const limiter = createRedisRateLimiter({
  client: {
    eval: (script, { keys, args }) => redis.eval(script, keys.length, ...keys, ...args),
  },
  keyPrefix: "prod:rl",
});

const guard = createRedisReplayGuard({
  client: { eval: (script, { keys, args }) => redis.eval(script, keys.length, ...keys, ...args) },
  keyPrefix: "prod:replay",
});
```

接线：

```ts
const surface = createSurface({
  registry,
  execute,
  session: () => verifiedSession,
  rateLimit: { maxRequests: 60, windowMs: 60_000, limiter },
  replay: { windowMs: 5 * 60_000, guard },
});
```

### 5.1 限流

- 固定窗口，key 包含窗口序号和稳定绑定哈希；
- 脚本原子执行 `INCR + PEXPIRE`；
- 超限返回 `RATE_LIMITED + retryAfterMs`；
- Redis 报错 / 返回值非法 → Surface 返回 `RATE_LIMIT_UNAVAILABLE`，不执行动作。

### 5.2 防重放

- key = session 哈希 + requestId 哈希；
- `SET NX PX` 原子占位；
- 第一次返回 true，窗口内重复返回 false；
- Redis 报错 → `REPLAY_GUARD_UNAVAILABLE`，不执行动作。

key 不直接写 userId / agentId / sessionId，避免把身份信息散落到 Redis 监控和慢查询里。

## 6. API 参考

### `createPostgresDelegationStore(options)`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `sql` | `SqlClient` | `query()` + `withTransaction()`；可用 `createPgSqlClient(pool)` |
| `ttlMs` | `number` | 默认 TTL，默认 10 分钟 |
| `maxTtlMs` | `number` | 最大 TTL，默认 1 小时 |
| `now` | `() => number` | 测试时钟；服务端时间 |

### `createPostgresOutboxEventBus(options)`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `sql` | `SqlClient` | 共享同一个数据库连接池 |
| `pollMs` | `number` | 轮询间隔；0 表示只手动 `flush()` |
| `batchSize` | `number` | 单批事件数，默认 100 |

返回值除 `DelegationEventBus` 外还有 `ready()` / `flush()` / `size()`，用于启动与测试。

### `createRedisRateLimiter(options)` / `createRedisReplayGuard(options)`

```ts
interface RedisEvalClient {
  eval(script: string, input: { keys: string[]; args: string[] }): Promise<unknown>;
}
```

只要求 EVAL 语义，不绑定 `ioredis` / node-redis。Lua 源与 `docs/production/*.lua` 保持一致。

## 7. 验证点

默认测试覆盖：

- 委托 store 的完整一致性套件；
- refresh / revoke 与 outbox 同事务；
- outbox 写失败时回滚撤销；
- 两个 outbox 消费者都收到 A 的撤销；
- publish 不会重复入队；
- 两个 Surface 共享 Redis 限流与重放窗口；
- Redis 异常结果会被 Surface fail-closed。

真实集成测试还覆盖：

- 真实 `pg` 的并发 refresh 只有一个成功；
- 真实 Redis EVAL 下的两副本共享窗口。

## 8. 已知限制

- 参考 outbox 消费者是轮询 + 本地游标，不是通用消息队列；大规模部署接 Redis / NATS / Kafka。
- 限流使用固定窗口，不是滑动窗口；突发流量可能落在窗口边界两侧。
- 未实现多租户字段；租户隔离可放进绑定哈希或扩展 port。
- 未接真实 SSO；`DelegationIdentity` 仍由企业实现。
- 审计表只是 schema，不包含本案例的落库适配器。
