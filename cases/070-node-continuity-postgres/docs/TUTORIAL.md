# Postgres 连续性后端

> 场景：用 Postgres 实现跨设备任务连续性的生产后端。
>
> 框架只提供 `ContinuityBackend` port；数据库与部署由宿主拥有。

## 1. 介绍

069 已经证明浏览器可以跨设备跟随、接管和分叉任务。它使用
`@plingjs/continuity-http/testing` 的内存后端，适合演示，但不适合生产：

- 进程重启后任务丢失；
- 两个 Node 副本各自看到一份 Map；
- `claim` / `compareAndSwap` 没有跨实例原子性。

070 回答一个更窄的问题：**同一个 `ContinuityBackend` 契约，换成 Postgres 事务后是否仍然成立？**

结论先写在这里：

- **Postgres 是任务与租约的事实来源**；
- **行锁负责跨实例原子裁决**，不是 Node 进程里的锁；
- **SSE / `onChange` 只是通知**，丢事件不会放宽权限；
- **一致性套件是验收门槛**：内存实现和 Postgres 实现都必须通过同一组不变量。

## 2. 快速开始

仓库默认测试不需要 Docker：

```bash
pnpm --filter @plingjs/case-070-node-continuity-postgres test
pnpm --filter @plingjs/case-070-node-continuity-postgres typecheck
```

测试用 PGlite 执行真实 Postgres SQL。接入真实 `pg.Pool` 时：

```ts
import pg from "pg";
import { createPgSqlClient } from "./lib/sql";
import { ensureContinuitySchema } from "./lib/schema";
import { createPostgresContinuityBackend } from "./lib/postgres-backend";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const sql = createPgSqlClient(pool);
await ensureContinuitySchema(sql);

const backend = createPostgresContinuityBackend({ sql });

const handler = createContinuityHandler({
  backend,
  identity: {
    async resolve({ request }) {
      const user = await verifySession(request.headers.get("cookie"));
      return user ? { userId: user.id } : null;
    },
  },
  basePath: "/pling/continuity",
});
```

`userId` 只能来自 `identity.resolve()` 已认证的会话，不能来自请求体。

## 3. 数据模型

```sql
create table pling_continuity_tasks (
  user_id text not null,
  session_id text not null,
  revision integer not null check (revision > 0),
  status text not null check (status in ('active', 'suspended', 'done')),
  goal text,
  envelope jsonb not null,
  owner_id text,
  lease_id text,
  lease_expires_at bigint,
  updated_at bigint not null,
  primary key (user_id, session_id)
);
```

主键按用户隔离。`envelope` 只保存有界、脱敏后的任务检查点；`owner_id` / `lease_id` /
`lease_expires_at` 是为了原子查询与索引单独展开的租约字段。

生产迁移建议使用企业自己的 migration 工具；案例里的 `ensureContinuitySchema()` 是最小可审阅 DDL，
不是迁移框架。

## 4. 事务与并发

### 4.1 创建任务

`create()` 使用单条 upsert：

```text
insert ... on conflict (user_id, session_id) do update
  where existing.updated_at < now - taskTtl
returning *
```

并发创建同一个 `(userId, sessionId)` 时，只有一个语句能返回行；另一个得到 `TASK_EXISTS`。
如果旧任务已经超过保留 TTL，则允许覆盖为新任务。

### 4.2 接管与写入

`claim / renew / release / compareAndSwap / remove` 都在事务里：

```text
begin
select ... where user_id = $1 and session_id = $2 for update
校验任务未过期、status、revision、owner / lease
写新行
commit
```

两个设备同时 `claim(preempt: true)` 时，第一个拿行锁后把 revision 从 N 改成 N+1；第二个拿到锁后看到
revision 已变化，返回 `REVISION_CONFLICT`。不会出现两个 owner 同时“成功”。

### 4.3 防丢写

`compareAndSwap` 必须同时匹配 `expectedRevision` 与 `ownerId + leaseId`。旧页面即使还拿着有效
`leaseId`，只要 revision 落后，就不能覆盖新检查点。租约已过期时返回 `LEASE_EXPIRED`；owner 不匹配时
返回 `OWNER_MISMATCH`。

### 4.4 过期与清理

案例用 `updated_at + taskTtlMs` 判断任务是否仍可读；`lease_expires_at` 单独判断执行权。
生产可以通过定时任务清理过期行，但清理不是正确性前提：所有读写都在 SQL 中检查时间与租约。

## 5. 多副本与通知

两个 `createPostgresContinuityBackend({ sql })` 实例共用同一 Postgres 时，数据与裁决天然共享。
案例测试验证了：A 实例创建，B 实例可读、可列、可接管；A 的旧 lease 立即失效。

`subscribe()` 只是当前进程内的加速器。多副本部署应接 `onChange`：

```ts
const backend = createPostgresContinuityBackend({
  sql,
  onChange: async (change) => {
    await redis.publish(`pling:continuity:${change.sessionId}`, JSON.stringify(change));
  },
});
```

`onChange` 在事务提交后调用，只包含以下元数据：

```ts
{
  type: "lease" | "checkpoint" | "status" | "cleared",
  sessionId,
  revision,
  status,
  ownerId?,
  leaseId?,
  leaseExpiresAt?,
  at,
}
```

它不包含 `summary`、消息正文、DOM 或敏感真值。通知失败不能回滚已提交的租约，也不能成为授权依据；
每次 `renew` / `compareAndSwap` 仍要在数据库里重新校验。

## 6. 一致性套件

`@plingjs/continuity-http/testing` 导出：

```ts
import {
  assertContinuityBackendConformance,
  runContinuityBackendConformance,
} from "@plingjs/continuity-http/testing";

const report = await assertContinuityBackendConformance(backend, {
  expiryTtlMs: 1_100,
  advanceTime: () => clock.advance(1_200),
});
```

`assert...` 失败会抛出 `ContinuityConformanceError`，其中 `report.checks` 保留每一项的名称、耗时与错误；
`run...` 返回报告而不抛错，适合 CI 生成诊断。

套件覆盖：

- 用户隔离；
- 重复 create；
- 无 `preempt` 不能抢占活跃 owner；
- 接管后旧 owner 失效；
- stale revision 的 CAS 冲突；
- renew 保持 owner / lease；
- release 后允许重认领；
- 非 owner remove 被拒绝；
- 租约过期 fail-closed。

**上线验收建议**：把一致性套件放进你的适配器测试，不只测“正常创建成功”。数据库适配器最容易漏掉的是
并发、stale write 与过期边界。

## 7. API 参考

### `createPostgresContinuityBackend(options)`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `sql` | `SqlClient` | `query()` + `withTransaction()`；可用 `createPgSqlClient(pool)` |
| `now` | `() => number` | 服务端时间；测试可注入可控时钟 |
| `taskTtlMs` | `number` | 任务保留时间，默认 2 小时 |
| `maxTasks` | `number` | `list()` 上限，默认 20 |
| `onChange` | `(change) => void \| Promise<void>` | 事务提交后的尽力通知；不含正文 |

### `createPgSqlClient(pool)`

接受最小 `query()` + `connect()` 接口，兼容 `pg.Pool`。事务封装按 `begin / commit / rollback`
执行，并在 `finally` 释放连接。

### `createPgliteSqlClient(db)`

仅供测试。它把 PGlite 的 `transaction()` 映射成同一套 `SqlClient`。

## 8. 验证点

```bash
pnpm --filter @plingjs/case-070-node-continuity-postgres test
```

7 项测试分别验证：

1. 一致性套件全部通过；
2. 并发 create 仅一个成功；
3. 并发 preempt 仅一个拿到 revision；
4. 两个 backend 实例共享数据库；
5. stale CAS 不覆盖新检查点；
6. `onChange` 只有元数据；
7. release 清空 owner 字段并可重认领。

真实 Postgres 上线前，建议额外做：连接池耗尽、事务取消、数据库主从切换、网络分区与长时间租约过期演练。

## 9. 已知限制

- 案例不内置 `pg` 依赖，也不替你选择迁移 / 连接池方案；
- `subscribe()` 只覆盖单实例本地通知；多副本必须接 `onChange`；
- `onChange` 是 at-least-once 语义的起点，去重由下游消费者负责；
- 未实现设备配对、扫码转移、跨设备审批或人工接力；
- 不做自动抢占；接管必须由用户显式触发；
- PGlite 不是生产 Postgres，不能替代真实并发压测。

## 10. 与框架的边界

`@plingjs/continuity-http` 只拥有 HTTP 契约与 `ContinuityBackend` port；Postgres 适配器留在案例。
这样企业可以选择 Postgres、MySQL、D1、Redis Streams + 数据库，甚至已有任务系统，而不被框架绑死。

如果多个企业的适配器反复证明同一组需求，再考虑抽出可选生产包；现在不把数据库、SSO 和消息队列
塞进主入口。
