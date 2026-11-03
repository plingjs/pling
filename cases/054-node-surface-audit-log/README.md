# 054 · Surface 审计落库

这个案例在 `cases/053-node-delegation-production-ports` 的生产端口基线上，补上
Agent Surface 的审计落库参考：

- `SurfaceAuditEvent` 只含身份、能力、记录、结果与耗时，不含输入参数或响应正文；
- Postgres 适配器把事件逐行写入 `surface_audit`，索引支持按 request / user / session 查询；
- 单实例内串行写入，保证事件顺序，并避免瞬时故障产生并发写风暴；
- 审计写入失败不会改变业务结果，但会通过 `onAuditError` 交给日志 / 指标 / 告警；
- PGlite 默认执行真实 Postgres SQL；真实 `pg` / Redis 集成测试默认 skip。

它仍然不是新的框架包，也不会让 `@plingjs/surface` 依赖 Postgres。企业可以照抄适配器，
或用自己的数据库、消息系统和保留策略实现同一套审计出口。

## 快速验证

```bash
pnpm --filter @plingjs/case-054-node-surface-audit-log test
pnpm --filter @plingjs/case-054-node-surface-audit-log typecheck
```

默认测试会同时回归从 053 继承的凭证、outbox、限流与防重放端口。审计相关测试在
`test/postgres-audit-sink.test.ts`。

真实基础设施：

```bash
docker compose -f cases/054-node-surface-audit-log/compose.yaml up -d
PLING_TEST_POSTGRES_URL=postgres://pling:pling@127.0.0.1:55432/pling \
PLING_TEST_REDIS_URL=redis://127.0.0.1:56379 \
pnpm --filter @plingjs/case-054-node-surface-audit-log test:integration
```

## 文件

| 文件 | 作用 |
| --- | --- |
| `lib/postgres-audit-sink.ts` | 把 `SurfaceAuditEvent` 参数化写入 `surface_audit`，串行排队并暴露 `flush()` |
| `test/postgres-audit-sink.test.ts` | 字段映射、敏感值不出库、索引查询、失败可观测、写入顺序 |
| `lib/postgres-store.ts` | 从 053 继承的 `DelegationStore` 参考实现 |
| `lib/postgres-event-bus.ts` | 从 053 继承的 outbox 事件总线 |
| `lib/redis-guards.ts` | 从 053 继承的 Redis 限流与防重放 |

## 接线

```ts
const audit = createPostgresSurfaceAuditSink({
  sql,
  onError: (error, event) => logger.error("surface audit failed", { error, event }),
});

const surface = createSurface({
  registry,
  execute,
  session: () => verifiedSession,
  onAudit: audit.sink,
  onAuditError: audit.onError,
});
```

`onAudit` 是旁路：审计失败不会让已经成功的业务动作看起来失败。生产环境应同时记录
错误日志并告警；需要参数级证据时，应回到业务后端按自己的合规规则记录，而不是扩展
Surface 事件。

完整用法、原理与验证点见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
