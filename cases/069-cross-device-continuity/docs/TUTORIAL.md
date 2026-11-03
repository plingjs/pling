# 跨设备任务连续性

> 检查点回答「做到哪」，租约回答「现在谁有权继续」。换设备恢复的是任务，不是页面。

## 1. 介绍

067 / 068 把任务连续性和执行租约放进了同一个浏览器：

- 检查点保存在 `localStorage`；
- 租约用 Web Locks 原子裁决；
- 标签页之间用 `BroadcastChannel` 通知。

这套实现很轻，但有一个天然边界：换手机、换电脑、换浏览器后，`localStorage` 不共享。
069 把同一份 `ContinuityAuthority` 契约搬到服务端：

```text
页面 A / 设备 A ─┐
                 ├─ HTTP + SSE ─ authority / backend（用户隔离、服务端时间、原子租约）
页面 B / 设备 B ─┘
```

框架不新增第二套任务模型，也不把点击、DOM 或截图传到服务端。变化只有一处：

```ts
continuity: {
  scope: "remote",
  authority: createHttpContinuityAuthority({ baseUrl: "/pling/continuity" }),
}
```

`createHttpContinuityAuthority` 来自可选集成包 `@plingjs/continuity-http`。它在仓库里直接使用
workspace 源码；对外安装：

```bash
pnpm add @plingjs/continuity-http @plingjs/agent
```

`scope: "tab" | "browser" | "remote"` 共用 `tasks()` / `follow()` / `takeover()` / `fork()`；
页面始终用自己的 registry 与 executor 执行动作。服务端只裁决任务身份、检查点版本和租约。

## 2. 快速开始

```bash
pnpm --filter @plingjs/case-069-cross-device-continuity dev
```

打开：

```text
页面      http://localhost:5189/demo/
服务      http://127.0.0.1:5190/pling/continuity
健康检查  http://127.0.0.1:5190/pling/continuity/health
```

`scripts/dev.mjs` 同时启动 Vite 与 continuity 服务；Vite 把 `/pling/continuity` 代理到 Node，
因此浏览器只需要同源请求，Cookie 不需要跨域。

### 2.1 两台设备 / 两个浏览器验证

1. 用两个浏览器，或普通窗口 + 隐私窗口，都打开页面。
2. 在 A 发起一个较慢的任务，例如「新增 6 条待办，每条单独提交」。
3. 在 B 打开助手浮窗，切到「任务」，等待 A 的任务出现。
4. 点「跟随」：B 只读看到目标和历史。
5. 点「接管」：B 成为 owner；A 收到 SSE 失权通知，立即停止模型请求并显示失权 `notice`。
6. 在 B 继续发消息；动作由 B 当前页面执行。

如果 B 不想抢任务，可以在跟随状态下直接输入新目标：框架会 fork 新任务，A 的原任务不受影响。

## 3. 详细功能

### 3.1 `scope: "remote"`

`remote` 不会自动创建浏览器 authority，必须显式注入：

```ts
const pling = createPling({
  agent: {
    config: { limits: { maxTurns: 100 } }, // demo；生产默认 10
    continuity: {
      scope: "remote",
      authority: createHttpContinuityAuthority({ baseUrl: "/pling/continuity" }),
      leaseTtlMs: 30_000,
      takeover: "manual",
    },
  },
});
```

缺少 `authority` 会在构造时报错。这是刻意的：没有远端裁决却声称跨设备，只会造成重复执行。

### 3.2 任务发现与三类动作

| 动作 | 任务身份 | 租约 | 用途 |
| --- | --- | --- | --- |
| 跟随 | 相同 | 不取得 | 看目标、历史、进度 |
| 接管 | 相同 | 从旧 owner 转给新 owner | 换设备继续原任务 |
| 分叉 | 新 | 新租约 | 基于当前进度试另一方案 |

默认只读跟随，接管必须由用户显式触发。`preempt: true` 不会由自动恢复或普通发送偷偷使用。

### 3.3 失权立即停

SSE 收到另一个 owner 的 `lease` 变化后，旧 owner 会：

- abort 当前模型请求；
- 停止续租与检查点写入；
- 清空确认队列与人工接力队列；
- 补一条失权 `notice`；
- 把角色切为 follower。

SSE 只是加速器。每次发送、续租和 CAS 写回仍会走 HTTP；后端返回 `OWNER_MISMATCH` /
`LEASE_EXPIRED` / `REVISION_CONFLICT` / `STORE_UNAVAILABLE` 时都按 fail-closed 停止。

### 3.4 revision 与租约

每次检查点写入都带 `expectedRevision`：

```text
read / claim 得到 revision = 7
compareAndSwap(expectedRevision = 7)
成功 → revision = 8
冲突 → REVISION_CONFLICT，不覆盖对方
```

租约由服务端时间裁决。客户端时钟只用于本地 UI，不作为租约是否有效的依据。

### 3.5 SSE 只广播元数据

`GET /pling/continuity/events` 只发送：

```ts
{
  type: "lease" | "checkpoint" | "status" | "cleared",
  sessionId,
  revision,
  status,
  ownerId?,
  leaseId?,
  leaseExpiresAt?,
  at
}
```

不广播消息正文、DOM、截图、Cookie、JWT 或敏感真值。follower 需要历史时再调用 `read()`。

### 3.6 用户隔离

服务端 authority 的所有方法都先取认证用户：

```ts
list(userId)
read(userId, sessionId)
create(userId, input)
claim(userId, sessionId, input)
...
```

请求体里的 `userId` 永远不作为身份来源。案例的 `demoIdentity()` 固定返回 `demo`，只用于本地演示；
生产应替换为已验证的 SSO 会话 / Cookie / JWT。

## 4. API

### 4.1 页面侧

```ts
import { createHttpContinuityAuthority } from "@plingjs/continuity-http";
```

```ts
const authority = createHttpContinuityAuthority({
  baseUrl: "/pling/continuity",
  credentials: "same-origin",       // 默认；Cookie 会被自动携带
  headers: () => ({ authorization: `Bearer ${token}` }), // 可选
  withCredentials: true,            // EventSource 默认也是 true
});
```

实现 `ContinuityAuthority`：

```ts
list(): Promise<ContinuityTaskSummary[]>
read(id): Promise<ResidencyEnvelope | null>
create(input): Promise<LeaseGrant>
claim(input): Promise<LeaseGrant>
renew(input): Promise<LeaseGrant>
release(input): Promise<void>
compareAndSwap(input): Promise<ResidencyEnvelope>
remove(input): Promise<void>
subscribe?(listener): () => void
dispose?(): void
```

网络失败统一映射为 `STORE_UNAVAILABLE`；401 映射为 `UNAUTHORIZED`。其他错误码原样映射为
`ContinuityAuthorityError`。

### 4.2 HTTP 路由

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

响应统一为 `{ ok: true, ... }` 或：

```json
{ "ok": false, "error": { "code": "REVISION_CONFLICT", "message": "任务版本已变化，请重新读取" } }
```

### 4.3 `createContinuityHandler`

```ts
import { createContinuityHandler } from "@plingjs/continuity-http";
import { createMemoryContinuityBackend } from "@plingjs/continuity-http/testing";
```

```ts
const handler = createContinuityHandler({
  backend: createMemoryContinuityBackend(), // 仅测试 / 本地演示
  basePath: "/pling/continuity",
  identity: {
    async resolve({ request, setCookie }) {
      const session = await verifySession(request); // 企业自己的 SSO / JWT / Cookie
      return session ? { userId: session.userId } : null;
    },
  },
  heartbeatMs: 15_000,
});
```

它是 Web 标准 `Request → Response` handler，可直接接到 Node、Bun、Deno、Cloudflare Workers
或 Serverless 适配器。身份、存储与广播都从 port 注入。

### 4.4 `ContinuityBackend`

生产存储实现这一组方法即可，每个方法都可以返回 `Promise`：

```ts
interface ContinuityBackend {
  list(userId: string): Awaitable<ContinuityTaskSummary[]>;
  read(userId: string, sessionId: string): Awaitable<ResidencyEnvelope | null>;
  create(userId: string, input: ContinuityCreateInput): Awaitable<LeaseGrant>;
  claim(userId: string, sessionId: string, input: ContinuityClaimInput): Awaitable<LeaseGrant>;
  renew(userId: string, sessionId: string, input: ContinuityRenewInput): Awaitable<LeaseGrant>;
  release(userId: string, sessionId: string, input: ContinuityReleaseInput): Awaitable<boolean>;
  compareAndSwap(userId: string, sessionId: string, input: ContinuityCasInput): Awaitable<ResidencyEnvelope>;
  remove(userId: string, sessionId: string, input: ContinuityReleaseInput): Awaitable<boolean>;
  subscribe?(userId: string, listener: (change: ContinuityChange) => void): () => void;
}
```

`ContinuityBackendError` 用稳定错误码告诉 handler 该返回 401 / 403 / 404 / 409 / 410 / 422 / 500。
任何未知异常统一变成 `STORE_UNAVAILABLE` 500，不会把数据库错误正文带回浏览器。

`@plingjs/continuity-http/testing` 的内存后端只用于测试与本地演示：单进程、无持久化、无外部广播，
不能当生产存储。

## 5. 原理

### 5.1 一次远程发送

```text
session.send(goal)
  → authority.create / claim/renew（HTTP）
  → 页面 loop.run()
  → 每个检查点 authority.compareAndSwap（HTTP）
  → final → release
```

模型请求仍在页面侧发起；跨设备只共享任务检查点与租约。不会把另一个设备的 DOM、动作引用或
执行闭包搬到本机。

### 5.2 接管时序

```text
B claim(expectedRevision, preempt: true)
  → 服务端原子校验 revision / owner / lease
  → 写入 B 的新 leaseId，revision + 1
  → SSE 广播 lease
  → A 的客户端收到事件 → session.abort() → 停止
  → B 读取最新检查点，重新观察当前页面后继续
```

服务端必须把「校验 + 写 lease + revision 递增」放在同一个事务里。案例的内存 Map 用单进程同步
方法模拟这一原子性；生产必须换成 Postgres 事务 / 行锁或等价机制。

### 5.3 为什么不能只依赖 SSE

网络会断、代理会缓冲、EventSource 会重连。SSE 只负责让 UI 尽快知道变化；真正的权限判断发生在
每次 HTTP 动作里。因此即使通知完全丢失，旧 owner 也会在下一次 renew / CAS 时被拒绝并停止。

### 5.4 恢复边界

恢复：目标、近期对话、摘要、事件、页面身份、开始页、任务状态。

不恢复：DOM、元素引用、滚动位置、待确认审批、人工接力、复合流程中间态、敏感真值。

新 owner 必须重新观察当前页面。已经发出但结果未知的动作不能自动重放。

## 6. 验证

自动化：

```bash
pnpm --filter @plingjs/continuity-http test
pnpm --filter @plingjs/continuity-http typecheck
pnpm --filter @plingjs/case-069-cross-device-continuity test
pnpm --filter @plingjs/case-069-cross-device-continuity typecheck
pnpm --filter @plingjs/agent test
```

覆盖：

- create / list / read / CAS / remove 全链路；
- 用户 A 看不到用户 B 的任务；
- live lease 下不能无 `preempt` 抢占；
- 显式接管后旧 owner renew 失败；
- revision 冲突不覆盖；
- SSE 只广播元数据，不广播检查点正文；
- 网络失败 / 未认证都 fail-closed；
- 两台模拟设备：B 接管后 A 通过 SSE 失权并停止；
- `scope: "remote"` 缺少 authority 时构造失败。

手工验证设备离线：

1. A 正在执行长任务时，在 DevTools → Network 选 Offline。
2. 等待下一次心跳 / CAS；A 应停止并显示「无法确认任务租约」类提示。
3. 恢复网络后，A 不应自动继续执行；需要重新跟随或接管。

## 7. 已知限制

- 案例使用 `@plingjs/continuity-http/testing` 的单进程内存后端，只作为语义参考；生产必须实现 `ContinuityBackend`，使用带事务的持久存储。
- 演示身份固定为 `demo`；生产必须接真实 SSO / 会话，且 Cookie 建议 `HttpOnly + Secure + SameSite`。
- 服务端只保存脱敏检查点与租约元数据，不保存 DOM、截图、Cookie、JWT 或敏感真值。
- 跨设备不自动恢复审批、人工接力、复合流程中间态。
- 租约只能阻止 Pling 自己的重复执行，不能替业务后端提供幂等；高风险动作仍需幂等键和服务端约束。
- 目前以 `fetch` + 原生 `EventSource` 为浏览器参考实现；React / Vue 适配器复用同一 authority 契约。
