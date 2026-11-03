# 070 · Postgres 连续性后端参考

这个案例把 `@plingjs/continuity-http` 的 `ContinuityBackend` port 接到真实 Postgres SQL，
证明生产存储可以用同一套一致性契约验收，而不是把数据库依赖塞进框架。

- 所有 `claim / renew / release / compareAndSwap / remove` 在事务内先 `SELECT ... FOR UPDATE`；
- `create` 用单条 upsert + 过期条件解决并发同名创建；
- 租约时间来自服务端注入时钟，不信任浏览器；
- `onChange` 在事务提交后尽力通知，可接 Redis / NATS / Postgres `NOTIFY`；
- 只保存脱敏检查点与租约元数据，不保存 DOM、截图、Cookie、JWT 或敏感真值。

它不是新的框架包，也不内置数据库驱动。企业可以照抄适配器，也可以只实现相同 port。

## 快速验证

```bash
pnpm --filter @plingjs/case-070-node-continuity-postgres test
pnpm --filter @plingjs/case-070-node-continuity-postgres typecheck
```

默认测试使用 PGlite，在进程内执行真实 Postgres SQL，不需要 Docker。测试覆盖：

- `@plingjs/continuity-http/testing` 的全部后端一致性检查；
- 并发同名 create 只有一个成功；
- 并发 `preempt` 只有一条事务拿到新 revision；
- 两个 backend 实例共享同一数据库，证明不是进程内 Map；
- stale CAS 不覆盖新检查点；
- `onChange` 不携带 summary / 消息正文；
- release 清空 owner 字段后可被其他 owner 重认领。

PGlite 验证 SQL 与事务语义，但不替代真实 Postgres 的并发、连接池与故障演练。生产上线仍应使用真实
Postgres 实例做一次多副本压测。

## 文件

| 文件 | 作用 |
| --- | --- |
| `lib/sql.ts` | `pg.Pool` / PGlite 的最小 SQL / 事务包装 |
| `lib/schema.ts` | `pling_continuity_tasks` 参考 DDL |
| `lib/postgres-backend.ts` | `ContinuityBackend` 的 Postgres 事务实现 |
| `test/helpers.ts` | PGlite、schema 与可控时钟 |
| `test/postgres-backend.test.ts` | 一致性契约、并发、跨实例、CAS 与事件脱敏 |

完整用法与原理见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
