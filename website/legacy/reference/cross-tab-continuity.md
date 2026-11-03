# 跨上下文续接参考

## `createPling({ agent: { continuity } })`

```ts
continuity:
  | false
  | "tab"
  | "browser"
  | {
      scope?: "tab" | "browser" | "remote";
      authority?: ContinuityAuthority;
      key?: string;
      leaseTtlMs?: number;
      takeover?: "manual" | "off";
      maxTasks?: number;
      ttlMs?: number;
    }
```

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `scope` | `"tab" \| "browser" \| "remote"` | `"tab"` | `"browser"` 跨标签页；`"remote"` 跨设备 |
| `authority` | `ContinuityAuthority` | browser 自动创建；remote 必填 | 自定义存储 / 后端裁决；测试可注入内存实现 |
| `key` | `string` | `"pling:continuity:v2"` | 仅 browser 使用；`localStorage` key 前缀，同 origin 所有标签页必须一致 |
| `leaseTtlMs` | `number` | `30_000` | 租约 TTL；owner 每 1/3 TTL 续租，最小 1s |
| `takeover` | `"manual" \| "off"` | `"manual"` | `"off"` 连手动接管也关闭 |
| `maxTasks` | `number` | `20` | `tasks()` 最多返回多少条 |
| `ttlMs` | `number` | 2 小时 | 任务信封过期时间 |

> `scope: "tab"` 的配置见[多页连续性参考](/reference/mpa-continuity)。

`scope: "remote"` 缺少 `authority` 会直接抛错：

```ts
continuity: {
  scope: "remote",
  authority: createHttpContinuityAuthority({ baseUrl: "/pling/continuity" }),
  leaseTtlMs: 30_000,
  takeover: "manual",
}
```

远程 authority 必须使用已认证用户、服务端时间与原子事务。SSE 只做通知；每次 `send` / `renew` /
`compareAndSwap` 仍走 HTTP。网络无法确认租约时客户端停止执行，不会乐观继续。

## `runtime.continuity`

| 成员 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 是否配置了 continuity |
| `scope` | `"tab" \| "browser" \| "remote"` | 当前模式 |
| `role` | `"owner" \| "follower" \| "unowned"` | 当前上下文角色 |
| `sessionId` | `string \| null` | 当前绑定的共享任务 id |
| `leaseLost` | `boolean` | 是否因接管 / 过期失权 |
| `completed` | `boolean` | 当前任务是否已收口 |
| `tasks()` | `Promise<ContinuityTaskSummary[]>` | 发现未过期任务 |
| `follow(id)` | `Promise<void>` | 只读跟随；不取得执行权 |
| `takeover(id)` | `Promise<void>` | 显式原子接管；旧 owner 失权 |
| `fork(id, options?)` | `Promise<string>` | 复制成新任务；返回新 `sessionId`，源任务不变 |
| `subscribe(fn)` | `() => void` | 任务 / 租约 / 角色变化 |
| `flush()` | `Promise<void>` | 等排队中的检查点写完 |

### `fork(sourceSessionId, { goal? })`

- 新建 `sessionId`、owner 与租约；
- 复制源任务经过修剪的 messages / summary / events；
- `goal` 省略时沿用源任务目标；
- 不调用源任务的 `claim / release / compareAndSwap`；
- 任务列表「分叉」，以及 follower 直接 `send()`，都走这个入口。

```ts
const forkedId = await runtime.continuity.fork(sourceId, { goal: "换一个方案" });
```

### `ContinuityTaskSummary`

```ts
{
  sessionId: string;
  revision: number;
  status: "active" | "suspended" | "done";
  goal?: string;
  updatedAt: number;
  ownerActive: boolean;  // 租约仍未过期（不代表模型正在请求）
}
```

## `ContinuityAuthority`

自定义后端实现这一份契约：

```ts
interface ContinuityAuthority {
  list(): Promise<ContinuityTaskSummary[]>;
  read(sessionId: string): Promise<ResidencyEnvelope | null>;
  create(input: CreateTaskInput): Promise<LeaseGrant>;
  claim(input: ClaimTaskInput): Promise<LeaseGrant>;
  renew(input: RenewLeaseInput): Promise<LeaseGrant>;
  release(input: ReleaseLeaseInput): Promise<void>;
  compareAndSwap(input: CompareAndSwapInput): Promise<ResidencyEnvelope>;
  remove(input: ReleaseLeaseInput): Promise<void>;
  subscribe?(listener: (change: ContinuityChange) => void): () => void;
}
```

关键约束：

- `claim` 必须在一次原子操作里检查当前 revision / owner / lease 过期时间；
- `compareAndSwap` 必须校验 `ownerId`、`leaseId` 与 `expectedRevision`；
- `renew` 只允许当前 owner 延长自己的租约；
- `takeover` 的 `preempt: true` 只由用户显式操作触发。

测试用：

```ts
import { createMemoryContinuityAuthority } from "@plingjs/agent";
const authority = createMemoryContinuityAuthority();
```

## 错误码

| 错误码 | 含义 |
| --- | --- |
| `TASK_EXISTS` | 同名任务已存在 |
| `NOT_FOUND` | 任务不存在或已过期 |
| `REVISION_CONFLICT` | 检查点版本冲突，需要重新读取 |
| `LEASE_HELD` | 任务正在另一个上下文执行，且未显式接管 |
| `LEASE_EXPIRED` | 租约过期，需要重新接管 |
| `OWNER_MISMATCH` | 当前上下文不是 owner |
| `LEASE_REVOKED` | 租约已撤销 / 任务已完成 |
| `UNAUTHORIZED` | 登录态 / 用户身份无法确认 |
| `STORE_UNAVAILABLE` | 存储、Web Locks 或远程 authority 不可用，fail-closed |
| `INVALID_STATE` | 配置不允许该操作 |

## 远程 HTTP 集成包

安装：

```bash
pnpm add @plingjs/continuity-http @plingjs/agent
```

`@plingjs/continuity-http` 主入口提供：

- `createHttpContinuityAuthority(options)`：浏览器侧 `ContinuityAuthority`，支持 Cookie / JWT、错误映射与 SSE；
- `createContinuityHandler({ backend, identity, ... })`：Web 标准 `Request → Response` handler；
- `ContinuityBackend` / `ContinuityIdentity` / `ContinuityBackendError`：宿主后端 port 与稳定错误码。

路由：

```text
GET    /pling/continuity/health
GET    /pling/continuity/session
GET    /pling/continuity/events
GET    /pling/continuity/tasks
POST   /pling/continuity/tasks
GET    /pling/continuity/tasks/:sessionId
PUT    /pling/continuity/tasks/:sessionId
DELETE /pling/continuity/tasks/:sessionId
POST   /pling/continuity/tasks/:sessionId/claim
POST   /pling/continuity/tasks/:sessionId/renew
POST   /pling/continuity/tasks/:sessionId/release
```

`backend` 方法可以同步或返回 Promise；handler 会 `await`，因此 Postgres 事务实现无需伪装成同步。
身份只来自服务端验证过的 Cookie / JWT / SSO 会话，不从请求体读取 `userId`。

`@plingjs/continuity-http/testing` 提供 `createMemoryContinuityBackend()`。它包含服务端时间、用户隔离、
revision / lease 校验、TTL、审计与订阅，但仍是单进程内存实现，只能用于测试与本地演示；生产必须换成
持久化事务存储与真实登录。

同一个入口还导出一致性套件：

```ts
import {
  runContinuityBackendConformance,
  assertContinuityBackendConformance,
} from "@plingjs/continuity-http/testing";

const report = await runContinuityBackendConformance(backend, {
  leaseTtlMs: 30_000,
  expiryTtlMs: 1_100,
  advanceTime: () => clock.advance(1_200),
  userIdPrefix: "my-adapter-ci",
});

await assertContinuityBackendConformance(backend, { userIdPrefix: "my-adapter-ci" });
```

`run...` 返回 `{ ok, checks }`；`assert...` 失败时抛出 `ContinuityConformanceError`，错误里保留同样 report。
检查项包括用户隔离、重复 create、无 preempt 的 claim、接管后旧 owner 失效、stale CAS、renew、
release 后重认领、remove 权限与租约过期。`subscribe` 是可选加速器，不在事实来源检查里强制要求。

Postgres 事务参考实现见 `cases/070-node-continuity-postgres`：行锁、并发 create / claim、跨实例可见性、
stale CAS、事件脱敏与 release 重认领都有可运行的 PGlite 测试。

## 事件

失权时 `AgentSession` 的事件流会补一条：

```ts
{ type: "notice", text: "当前页面已失去任务执行权（可能已被其他标签页接管），本页已停止执行。" }
```

确认队列与人工接力队列由 runtime 在 `onLeaseLost` 时清空。

用户主动 `session.cancel()` / 点「停止」时，owner 会立即停止续租并 `release` 租约，
任务状态变为 `suspended`；本页再次发送会以 `preempt: false` 重新认领同一个任务，
若已被其他上下文接管则返回 `LEASE_HELD`。

## 不恢复

DOM、元素引用、滚动位置、审批、人工接力、敏感真值、动作执行权都不恢复。
新 owner 使用自己的 registry / executor，必须重新观察页面。
