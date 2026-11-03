# 053 · 生产适配器参考

这个案例把 `docs/PRODUCTION-01.md` 的蓝图落成可运行的 Node 参考实现：

- Postgres 凭证 store：token 只存哈希，refresh / revoke 与 outbox 同事务；
- Postgres outbox 事件总线：每个实例用自己的游标消费新事件；
- Redis 固定窗口限流与原子防重放；
- 两副本共享限流 / 重放、事务回滚、事件隔离测试。

它不是新的框架包，也不会把 Postgres / Redis 依赖塞进 `@plingjs/delegation` 或 `@plingjs/surface`。
企业可以照抄适配器，也可以只实现相同 port。

## 快速验证

```bash
pnpm --filter @plingjs/case-053-node-delegation-production-ports test
pnpm --filter @plingjs/case-053-node-delegation-production-ports typecheck
```

PGlite 会在进程内执行真实 Postgres SQL，因此默认测试不需要 Docker。真实 `pg` / `ioredis`
集成测试默认 skip；需要时先启动基础设施：

```bash
docker compose -f cases/053-node-delegation-production-ports/compose.yaml up -d
PLING_TEST_POSTGRES_URL=postgres://pling:pling@127.0.0.1:55432/pling \
PLING_TEST_REDIS_URL=redis://127.0.0.1:56379 \
pnpm --filter @plingjs/case-053-node-delegation-production-ports test:integration
```

## 文件

| 文件 | 作用 |
| --- | --- |
| `lib/postgres-client.ts` | `pg.Pool` / PGlite 的最小 SQL / 事务包装 |
| `lib/postgres-store.ts` | `DelegationStore` 的 Postgres 参考实现 |
| `lib/postgres-event-bus.ts` | outbox 消费者；按本地游标分发给 SSE |
| `lib/redis-guards.ts` | `SurfaceRateLimiter` / `SurfaceReplayGuard` 的 Redis 实现 |
| `test/postgres-store.test.ts` | 一致性套件、同事务、回滚 |
| `test/postgres-event-bus.test.ts` | 两实例消费、dedupe、用户隔离 |
| `test/redis-guards.test.ts` | 两 Surface 共享预算与重放窗口 |

## 关键假设

- Postgres 是凭证事实来源；Redis 或 SSE 失败不能放宽授权。
- `delegation_outbox.dedupe_key` 唯一：store 写入后，handler 的 `publish()` 再写同一事件不会重复入队。
- outbox 消费者是“每实例一个游标”，适合参考和小规模部署；大规模扇出应接 Redis / NATS。
- Redis key 存稳定绑定的 SHA-256，不直接写 user / agent / session 原文。
- 限流是固定窗口；业务额度、金额和审批仍需业务后端判断。

完整用法与原理见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
