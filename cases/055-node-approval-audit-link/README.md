# 055 · 审批与审计关联

054 解决了“Surface 操作有没有审计”，055 再回答“这次高风险操作为什么被允许”：

- 宿主执行器按 `requestId + capability + record + user + agent + session` 找回已消费的审批挑战；
- Surface 把公开的 `approvalId`（本案例用 `challenge_id`）写入 `surface_audit.approval_id`；
- `approval_challenges_request_idx` 服务正向关联，`surface_audit_approval_idx` 服务按审批反查；
- 审批 id 只进入审计，不进入 Agent 看到的 Surface 响应；
- 关联查询失败不改变业务结果，审计行仍以 `approval_id = null` 落库，同时上报错误；
- 不记录 challengeToken、receipt token、token hash 或业务参数。

这个案例继承 053 / 054 的 Postgres 凭证、outbox、Redis 闸门与审计落库基线，新增文件在
`lib/postgres-approval-link.ts` 与 `test/approval-audit-link.test.ts`。

## 快速验证

```bash
pnpm --filter @plingjs/case-055-node-approval-audit-link test
pnpm --filter @plingjs/case-055-node-approval-audit-link typecheck
```

默认测试使用 PGlite，不需要 Docker。真实 Postgres / Redis 集成测试需要基础设施：

```bash
docker compose -f cases/055-node-approval-audit-link/compose.yaml up -d
PLING_TEST_POSTGRES_URL=postgres://pling:pling@127.0.0.1:55432/pling \
PLING_TEST_REDIS_URL=redis://pling:pling@127.0.0.1:56379 \
pnpm --filter @plingjs/case-055-node-approval-audit-link test:integration
```

## 接线

```ts
const audit = createPostgresSurfaceAuditSink({ sql });
const lookup = createPostgresApprovalEvidenceLookup({ sql });
const execute = withApprovalEvidence(
  (id, args) => executor.execute(id, args),
  lookup,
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

完整原理、边界与验证点见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
