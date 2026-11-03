# Surface 审计落库：以 Postgres 为例

> 场景：把 Surface 审计事件写入 Postgres。
>
> 框架提供事件与错误出口；数据库与告警系统由企业拥有。

## 1. 介绍

`@plingjs/surface` 的 `onAudit` 是**旁路观察口**：每次 `handle()` 结束后，它收到一条
`SurfaceAuditEvent`。事件只包含关联与结果元数据：

```text
谁（userId / agentId / sessionId / delegationId）
做了什么（capability / record）
结果如何（outcome / code / durationMs）
```

它刻意**不包含**：

- `input` 参数、响应正文；
- Cookie、JWT、委托 token；
- prompt、模型回复、页面正文；
- 完整手机号、证件号等敏感值。

这个案例回答三个工程问题：

1. 如何把事件参数化、按顺序写进 Postgres 的 `surface_audit`；
2. 如何验证敏感输入没有混进审计表；
3. 审计库写失败时，如何既不破坏业务结果，又不让失败静默消失。

## 2. 快速开始

默认测试使用 PGlite，在进程内执行真实 Postgres SQL，不需要 Docker：

```bash
pnpm --filter @plingjs/case-054-node-surface-audit-log test
pnpm --filter @plingjs/case-054-node-surface-audit-log typecheck
```

需要真实 Postgres / Redis 时：

```bash
docker compose -f cases/054-node-surface-audit-log/compose.yaml up -d
PLING_TEST_POSTGRES_URL=postgres://pling:pling@127.0.0.1:55432/pling \
PLING_TEST_REDIS_URL=redis://127.0.0.1:56379 \
pnpm --filter @plingjs/case-054-node-surface-audit-log test:integration
```

真实集成测试默认 skip；连接失败不会被伪装成通过。

## 3. 接入

### 3.1 创建 SQL 客户端

案例复用 `lib/postgres-client.ts` 的最小接口。真实项目可以包 `pg.Pool`：

```ts
import pg from "pg";
import { createPgSqlClient } from "./lib/postgres-client";

const sql = createPgSqlClient(new pg.Pool({ connectionString: process.env.DATABASE_URL }));
```

适配器只依赖 `query(sql, params)`；事务、连接池和迁移仍由企业管理。

### 3.2 创建审计 sink

```ts
import { createPostgresSurfaceAuditSink } from "./lib/postgres-audit-sink";

const audit = createPostgresSurfaceAuditSink({
  sql,
  onError: (error, event) => {
    logger.error("surface audit failed", { error, event });
    auditFailures.inc({ capability: event.capability ?? "unknown" });
  },
});
```

### 3.3 接到 Surface

```ts
import { createSurface } from "@plingjs/surface";

const surface = createSurface({
  registry,
  execute,
  session: () => verifiedSession,
  expose: ["orders.view", "orders.update"],
  onAudit: audit.sink,
  onAuditError: audit.onError,
});
```

业务执行链路不变。审计在响应返回前同步入队，但不阻塞响应；`audit.flush()` 用于优雅停机
或测试中等待队列清空。

## 4. 数据约定

### 4.1 字段映射

| `SurfaceAuditEvent` | `surface_audit` |
| --- | --- |
| `at` | `at` |
| `requestId` | `request_id` |
| `userId` | `user_id` |
| `agentId` | `agent_id` |
| `sessionId` | `session_id` |
| `capability` | `capability` |
| `record` | `record_id` |
| `outcome` | `outcome` |
| `code` | `error_code` |
| `durationMs` | `duration_ms` |
| `protocol / method / delegationId` | `metadata` |

054 的审计写入保持不关联审批（`approval_id` 留空）。055 已在框架层增加
`SurfaceExecutionContext` / `SurfaceExecutionResult.approval` 与 `SurfaceAuditEvent.approvalId`，
由 `cases/055-node-approval-audit-link` 验证；仍不允许业务把任意内容塞进 `metadata`。

### 4.2 为什么 metadata 不再放业务数据

`metadata` 只保留协议字段。否则很快会变成“什么都能塞”的第二个参数表：

- 敏感值会绕过脱敏管线；
- 查询和保留策略无法统一；
- 审计表容易变成影子业务库。

需要参数级证据时，应回到业务后端的事务 / outbox 中记录，并按企业的合规规则处理哈希、
字段名和脱敏值。

## 5. 底层原理

### 5.1 写入是串行队列

每次 `sink(event)` 都排在上一笔之后：

```text
handle(A) → sink(A) ─┐
handle(B) → sink(B) ─┼→ INSERT A → INSERT B → INSERT C
handle(C) → sink(C) ─┘
```

好处：

- 审计行大致按事件发生顺序写入；
- 数据库瞬时抖动时，不会因为每个请求各自重试而形成写风暴；
- `flush()` 只需等待当前队尾。

代价：单个实例的审计吞吐受串行写入限制。大规模部署应把 `sink` 换成企业消息队列 / 日志
管道；Surface 的 `onAudit` 接口不需要改变。

### 5.2 失败为什么不回滚业务

业务动作已经由 executor 完成。此时把审计失败改成协议失败，会让用户看到“操作失败”，
但真实副作用已经发生，反而更危险。

正确做法是：

```text
业务结果正常返回
  + 审计失败进入 onAuditError
  + 日志 / 指标 / 告警持久化
  + 必要时由企业的补偿或高风险操作 outbox 处理
```

框架的 `safeAudit()` 同时保证：`onAudit` 同步抛错、Promise reject、甚至 `onAuditError`
自身失败，都不会改变协议响应。

### 5.3 SQL 全部参数化

```sql
insert into surface_audit (
  at, request_id, user_id, agent_id, session_id, capability, record_id,
  outcome, error_code, duration_ms, metadata
) values (
  $1::timestamptz, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb
)
```

不拼接表名、列名或值。`record` 与 capability 即使来自页面声明，也只作为参数写入。

## 6. API 参考

### `createPostgresSurfaceAuditSink(options)`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `sql` | `SqlExecutor` | 只要求 `query(sql, params)`；复用企业连接池 |
| `onError` | `(error, event) => void \| Promise<void>` | 可选；审计写入失败时通知日志 / 指标 / 告警 |

返回：

| 成员 | 类型 | 说明 |
| --- | --- | --- |
| `sink` | `SurfaceAuditSink` | 传给 `createSurface({ onAudit })` |
| `onError` | `SurfaceAuditErrorHandler` | 传给 `createSurface({ onAuditError })` |
| `flush()` | `Promise<void>` | 等待当前队列清空；不会因历史失败 reject |

### `SurfaceOptions.onAuditError`

```ts
onAuditError?: (error: unknown, event: SurfaceAuditEvent) => void | Promise<void>;
```

审计回调失败时调用。它本身抛错或 reject 也不会影响业务结果。生产环境应显式提供，
否则框架仍保持“失败不阻塞业务”的兼容行为，但审计可能静默丢失。

## 7. 验证点

默认测试覆盖：

- 一行审计记录的字段映射与耗时；
- `request_id / user_id / session_id` 可查询；
- 输入中的手机号、证件号、token 不出现在审计表；
- 审计 INSERT 失败时业务仍成功，且 `onAuditError` 收到原始错误与同一事件；
- 多条事件按触发顺序串行写入。

从 053 继承的回归测试仍然覆盖：委托凭证事务与 outbox、事件隔离、Redis 限流与防重放。

## 8. 已知限制

- 单实例串行队列，不是跨实例顺序保证；多副本审计应进入统一日志 / 消息管道。
- 没有自动重试；瞬时失败交给 `onAuditError` 与企业的告警 / 重放机制。
- 没有数据保留、分区、归档与不可变存储策略；这些属于企业合规配置。
- 未填 `approval_id`；审批关联由后续案例 055 验证。
- PGlite 能验证 SQL 与事务语义，但不能替代真实 Postgres 的连接池、并发与故障注入测试。
