# 审批与审计关联：把 challenge 接到 surface_audit

> 场景：把一次性审批 challenge 与 `surface_audit` 记录关联起来。
>
> 框架定义证据契约；审批服务与数据库由企业拥有。

## 1. 介绍

一条 Surface 审计通常能回答：

```text
谁发起（user / agent / session）
做了什么（capability / record）
结果如何（outcome / code / duration）
```

但对高风险动作，还缺一个关键问题：**哪一次真人审批允许了它？**

055 把这条链补齐：

```text
Agent invoke(requestId)
  → executor 走现有 policy / 真人审批
  → 审批后端生成 challenge，用户 grant + consume
  → executor 执行真实动作
  → 宿主按 requestId 找回已消费 challenge
  → Surface 把 approvalId 写进审计
  → 协议响应剥离 approvalId，Agent 看不到
```

框架不签发审批，也不判断审批是否有效。它只定义“执行结果可以附带一个公开审批 id”，
并负责把它安全地送到审计出口。

## 2. 快速开始

```bash
pnpm --filter @plingjs/case-055-node-approval-audit-link test
pnpm --filter @plingjs/case-055-node-approval-audit-link typecheck
```

真实基础设施：

```bash
docker compose -f cases/055-node-approval-audit-link/compose.yaml up -d
PLING_TEST_POSTGRES_URL=postgres://pling:pling@127.0.0.1:55432/pling \
PLING_TEST_REDIS_URL=redis://pling:pling@127.0.0.1:56379 \
pnpm --filter @plingjs/case-055-node-approval-audit-link test:integration
```

## 3. 三个契约

### 3.1 执行上下文

```ts
interface SurfaceExecutionContext {
  requestId: string;
  capability: string;
  record?: string;
  session: { agentId: string; sessionId: string; userId: string } | null;
}
```

Surface 调用宿主执行器时传入它。宿主已经知道这些值，不需要从 Agent 参数里猜。

### 3.2 执行证据

```ts
type SurfaceExecutionResult = ExecResult & {
  approval?: { id: string };
};
```

`approval.id` 只能是审批 challenge / receipt 的**公开关联 id**，不能是 token、token hash、
challengeToken 或 receipt token。它不参与权限判断，只用于审计关联。

### 3.3 审计事件

```ts
interface SurfaceAuditEvent {
  // ...
  approvalId?: string;
}
```

Surface 从执行结果拿到证据后，写入审计事件；随后把证据从协议响应里剥离。外部 Agent 即使
拿到完整响应，也不会看到审批 id。

## 4. 生产查询

参考查询在 `lib/postgres-approval-link.ts`：

```sql
select challenge_id
from approval_challenges
where request_id = $1
  and capability = $2
  and record_id is not distinct from $3
  and user_id = $4
  and agent_id = $5
  and session_id = $6
  and consumed_at is not null
order by consumed_at desc
limit 1
```

为什么绑定全部字段：

- 只按 `requestId` 查，错误数据可能把审批 A 关联到操作 B；
- `capability + record` 保证动作与目标一致；
- `user / agent / session` 保证委托身份一致；
- `consumed_at is not null` 保证只有真正被消费的审批才进入审计。

`docs/production/postgres-schema.sql` 增加 `approval_challenges_request_idx`，避免按 request 查询
退化成全表扫描；同时用 `surface_audit_approval_idx` 支持按审批 id 反查受影响的操作。

## 5. 接线

```ts
const audit = createPostgresSurfaceAuditSink({ sql });
const lookup = createPostgresApprovalEvidenceLookup({ sql });

const execute = withApprovalEvidence(
  (id, args) => executor.execute(id, args),
  lookup,
  {
    onError: (error, context) => {
      auditFailures.inc({ kind: "approval_link" });
      logger.error("approval audit link failed", { error, context });
    },
  },
);

const surface = createSurface({
  registry,
  execute,
  session: () => verifiedSession,
  onAudit: audit.sink,
  onAuditError: audit.onError,
});
```

## 6. 失败语义

审批关联是审计增强，不是业务授权：

- 查询失败时不改写 executor 结果；
- 审计行仍然写入，`approval_id` 为 `null`；
- `onError` 收到错误和完整执行上下文，用于日志、指标和告警；
- 错误处理器自身失败也不会外溢。

这比“关联失败就让业务失败”更安全：真实副作用已经发生，不能因为审计查询失败把结果伪装成失败。
但企业必须对 `approval_id = null` 的高风险审计做告警或复核。

## 7. API 参考

### `createPostgresApprovalEvidenceLookup({ sql })`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `sql` | `SqlExecutor` | 只读查询连接池 |

返回 `{ findApprovalId(context): Promise<string | null> }`。开放模式没有已验证会话时直接返回 null。

### `withApprovalEvidence(execute, lookup, options?)`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `execute` | `SurfaceExecute` | 现有 executor 包装 |
| `lookup` | `PostgresApprovalEvidenceLookup` | 审批关联查询 |
| `options.onError` | `(error, context) => void` | 关联失败的非致命通知 |

返回新的 `SurfaceExecute`：先执行原动作，再附加审批证据。

### `createPostgresSurfaceAuditSink({ sql, onError? })`

与 054 相同，但 INSERT 增加 `approval_id`：

```sql
insert into surface_audit (..., approval_id, metadata)
values (..., $11, $12::jsonb)
```

## 8. 验证点

- 已消费 challenge 的 `challenge_id` 被写入 `surface_audit.approval_id`；
- Agent 响应不包含该 id，审计也不含 challengeToken / receipt token / hash；
- session 不一致时不会误关联；
- 关联查询失败时业务成功、审计行仍写入、`onError` 被调用；
- 054 / 053 的审计、凭证、outbox、限流与防重放回归测试继续通过。

## 9. 已知限制

- 审批 challenge / receipt 的存储仍由企业实现；本案例只读取 `approval_challenges`。
- 关联查询会在业务执行后增加一次数据库读；高 QPS 时应使用索引、只读副本或本地缓存。
- 审计表只有一个 `approval_id` 字段；复合流程中多次附加审批时，后续需要 `approval_ids` 或独立关联表。
- 没有自动修复 `approval_id = null` 的高风险审计；这属于企业告警与复核流程。
