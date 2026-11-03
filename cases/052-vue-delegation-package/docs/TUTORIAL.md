# 委托凭证集成包

> 对应案例：052  
> 对应包：`@plingjs/delegation`  
> 前置案例：049（凭证生命周期）、050（SSE 失效广播）、051（多实例参考实现）

## 1. 介绍

049、050、051 逐层证明了委托凭证的生命周期、撤销广播和多实例一致性。但它们把同一套客户端、HTTP 路由、错误码和 SSE 帧留在了案例里。052 回答下一个工程问题：

**怎样让企业只实现自己的数据库、消息系统和登录，而不是每次重写一遍协议？**

答案是增加一个可选集成包 `@plingjs/delegation`。它不进入页面执行内核，也不进入 `@plingjs/surface`；只有需要“外部 Agent + 委托凭证”的平台团队才安装它。

```text
浏览器 5213
  ├─ /delegation-a → 实例 A 5214
  └─ /delegation-b → 实例 B 5215
          │                 │
          └──── .data ──────┘
              credentials.json   共享凭证哈希与撤销状态
              events.jsonl       跨进程 credential_revoked 日志
```

### 包与案例的分界线

| 放在 `@plingjs/delegation` | 留在案例 / 企业后端 |
| --- | --- |
| 凭证、事件、错误码契约 | Postgres / MySQL / Redis schema |
| 内存 store / 内存事件总线 | 文件 store、Redis Pub/Sub、outbox |
| `SurfaceSession` 映射 | 真实 SSO / Cookie / JWT / session service |
| 浏览器客户端 | 业务页面与凭证控制台 |
| Web `Request → Response` HTTP / SSE handler | Node `http`、Bun、Deno、Serverless 适配 |
| store / event bus 一致性套件 | Postgres / Redis / NATS 的并发与投递集成测试 |

### 052 改了什么

1. `demo/delegation/client.ts` 被删除，页面直接 import `@plingjs/delegation`。
2. `lib/delegation-server.mjs` 不再写路由和 SSE 帧，只做 Node `http` → Web `Request` 的转换。
3. 文件 store 改为抛出包里的 `DelegationError`，保证 HTTP 状态与错误码一致。
4. 案例仍保留三个可替换适配器：文件 store、文件事件日志、签名 Cookie。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-052-vue-delegation-package dev
```

打开 `http://localhost:5213/demo/`。

| 服务 | 地址 |
| --- | --- |
| 页面 | `http://localhost:5213/demo/` |
| 凭证实例 A | `http://127.0.0.1:5214` |
| 凭证实例 B | `http://127.0.0.1:5215` |

Vite 把同源 `/delegation-a`、`/delegation-b` 代理到两个实例。浏览器的 Cookie 始终属于 `5213` 这个源，不需要跨域。

首次启动会创建案例目录下的 `.data/`。它只用于本地参考实现，已被 `.gitignore` 排除。

生产项目安装包：

```bash
pnpm add @plingjs/delegation @plingjs/surface
```

## 3. 手动验证

### 3.1 共享会话

页面加载后应显示：

```text
共享会话  A = B · 同一用户
SSE：A 已连接 · B 已连接
```

初始化必须按顺序请求两个实例：

```ts
const first = await clients.A.ensureSession();
const second = await clients.B.ensureSession();
```

如果并行请求，两边都可能看不到 Cookie，于是各自签发不同的用户。这是多实例 demo 的真实竞态。

### 3.2 A 签发，B 调用

1. 保持 API 实例为 A，点“签发委托”。
2. 切到实例 B。
3. 选择 `T-1001`，点“关闭所选工单”。

预期：工单关闭。B 没有 A 的内存状态，它读取的是共享凭证文件。

### 3.3 跨实例撤销

1. 保持 API 实例 B，点“在实例 A 撤销”。
2. 观察状态变成“已撤销”，广播行出现撤销事件。
3. 再点“关闭所选工单”。

预期：返回 `SESSION_REVOKED`，业务动作不执行。

两条 SSE 可能都收到同一个事件。页面按 `credentialId` 做幂等处理，只更新提示，不重复改状态。

### 3.4 断流兜底

1. 重新签发凭证。
2. 暂停事件流。
3. 在另一个实例撤销。
4. 执行 `describe` 或 `invoke`。

预期：页面不会立刻变色，但调用前的 `introspect` 会从共享 store 读到 `revokedAt`，返回 `SESSION_REVOKED`。

### 3.5 自动化验证

```bash
pnpm --filter @plingjs/case-052-vue-delegation-package test
pnpm --filter @plingjs/case-052-vue-delegation-package typecheck
pnpm --filter @plingjs/case-052-vue-delegation-package build
```

其中 `test/multi-instance.test.mjs` 会启动两个真实 HTTP 实例，验证：

- A 建立的签名会话 B 能识别；
- A 签发、B introspect；
- A 撤销后 B 的 SSE 收到事件；
- B introspect 已撤销 token 返回 409；
- 进程重启后共享 store 仍能恢复撤销状态。

## 4. 原理

### 4.1 三个 port

包不拥有企业基础设施，只定义三个小接口：

```ts
interface DelegationStore {
  issue(input): IssuedDelegation | Promise<IssuedDelegation>;
  introspect(input): DelegationCredentialView | Promise<DelegationCredentialView>;
  refresh(input): IssuedDelegation | Promise<IssuedDelegation>;
  revoke(input): DelegationCredentialView | Promise<DelegationCredentialView>;
}

interface DelegationEventBus {
  subscribe(userId, listener): () => void;
  publish(event): void | Promise<void>;
  close(): void;
}

interface DelegationIdentity {
  resolve(context): DelegationSessionView | null | Promise<DelegationSessionView | null>;
}
```

`DelegationStore` 的返回值允许同步或异步，因此文件适配器与数据库适配器可以共用同一契约；handler 内部统一 `await`。
`DelegationEventBus.publish()` 也允许同步或异步。handler 会等待它，但把通知失败当作非致命：凭证状态
已经由 store 提交，下一次 introspect 仍会拒绝已撤销凭证。生产 outbox 应在 store 的同一事务里写事件，
event bus 只负责扇出。

### 4.2 Web handler 是传输边界

```ts
const handler = createDelegationHandler({
  store,
  events,
  identity,
  basePath: "/delegation",
});

const response = await handler.handle(request);
```

它使用 Web 标准 `Request → Response`，固定提供：

```text
GET  /delegation/health
GET  /delegation/session
GET  /delegation/events       SSE
POST /delegation/issue
POST /delegation/introspect
POST /delegation/refresh
POST /delegation/revoke
```

Node 适配器只负责三件事：收集请求体、把 Node 头转换成 `Headers`、把响应体流写回 `ServerResponse`。路由、SSE 帧、cookie 附加与错误映射都在包里。

### 4.3 身份与凭证是两层

```text
Cookie / JWT / SSO
  → DelegationIdentity.resolve()
  → { userId, expiresAt }

POST /delegation/issue
  → DelegationStore.issue({ userId, agentId, scope })
  → { token, credentialId, delegationId, sessionId, ... }
```

身份层证明“当前是谁”；store 再决定“这个 Agent 在这次会话里能做什么”。两者不能混在一起。

`introspect` 只需要 Bearer token，不要求 Cookie；`refresh` / `revoke` 同时要求当前用户会话，store 会拒绝跨用户操作。

### 4.4 token 只返回一次

store 只保存 token 的 SHA-256 哈希。`introspect` 返回 `DelegationCredentialView`，不含 token 或哈希；浏览器用 `toSurfaceSession()` 映射：

```ts
const credential = await client.introspect(token);
const session = toSurfaceSession(credential);

createSurface({
  registry,
  execute,
  session: () => session,
});
```

### 4.5 SSE 是加速器，不是事实来源

`revoke` / `refresh` 会向同一个 `userId` 发布：

```json
{
  "type": "credential_revoked",
  "reason": "revoked",
  "at": 1760000000000,
  "credentialId": "dcr_...",
  "delegationId": "del_...",
  "sessionId": "ses_...",
  "userId": "user-1",
  "agentId": "codex"
}
```

事件在进入浏览器前会做白名单规整。即使 SSE 断了，下一次 Surface 调用前的 `introspect` 仍会拒绝已撤销凭证。

## 5. API 参考

### 5.1 `createDelegationHandler(options)`

| 选项 | 说明 |
| --- | --- |
| `store` | 必填，`DelegationStore` |
| `events` | 必填，`DelegationEventBus` |
| `identity` | 必填，解析当前用户 |
| `basePath` | 默认 `/delegation` |
| `instanceId` | 健康检查与 session 响应中的实例标识 |
| `now` | 注入时钟，测试用 |
| `heartbeatMs` | SSE 心跳，默认 15000；0 关闭 |
| `maxBodyBytes` | JSON 请求体上限，默认 32KB |

### 5.2 内存适配器

```ts
import {
  createMemoryDelegationStore,
  createMemoryDelegationEventBus,
} from "@plingjs/delegation";

const store = createMemoryDelegationStore({ ttlMs: 10 * 60_000 });
const events = createMemoryDelegationEventBus();
```

只适合本地开发与测试。生产需要数据库事务与 Redis / NATS / outbox。

### 5.3 浏览器客户端

```ts
const client = createDelegationClient({ baseUrl: "/delegation" });

const session = await client.ensureSession();
const issued = await client.issue({ agentId: "codex", scope: ["search_orders"] });
const view = await client.introspect(issued.token);
const rotated = await client.refresh(issued.token);
await client.revoke(rotated.token);

const connection = client.openEvents(
  (event) => markRevoked(event),
  (state) => console.log(state),
);
connection.close();
```

默认使用 `credentials: "same-origin"` 与浏览器 `EventSource`；跨域部署需要宿主显式调整。

### 5.4 适配器一致性套件

案例里的文件 store 已经用 `@plingjs/delegation/testing` 验证过。企业换成 Postgres / MySQL /
Redis 时，也可以先跑同一组不变量，再接真实流量：

```ts
import {
  assertDelegationEventBusConformance,
  assertDelegationStoreConformance,
  runDelegationStoreConformance,
} from "@plingjs/delegation/testing";

await assertDelegationStoreConformance(productionStore, {
  userIdPrefix: `ci-${process.env.CI_RUN_ID}`,
});
await assertDelegationEventBusConformance(productionEvents);
```

store 套件覆盖：

- `issue → introspect` 不泄露 token / hash，scope 去重并保持首次出现顺序；
- 两次签发不复用 token、credentialId、delegationId 或 sessionId；
- `refresh` 换 token，但保持 `userId / agentId / sessionId / delegationId / scope / expiresAt`；
- 旧 token 立即失效；跨用户 `refresh / revoke` 不改变原凭证；
- `revoke` 立即失效，伪造 token / 空 scope / 过期都返回稳定错误码。

事件总线套件覆盖按用户隔离、未知字段剥离、取消订阅、坏事件过滤，以及单个订阅者抛错不影响
其他订阅者。

```ts
const report = await runDelegationStoreConformance(productionStore);
if (!report.ok) console.table(report.checks.filter((check) => !check.ok));
```

`run*` 返回完整报告，`assert*` 失败时抛出带报告的 `DelegationConformanceError`，不依赖
Vitest / Jest。默认过期检查用 1100ms TTL，数据库时间精度较粗时可传 `expiryTtlMs` /
`expiryWaitMs`。

::: warning 只在测试环境运行
套件会签发一次性凭证，而且没有删除 API。请使用可丢弃的测试数据库或命名空间，不要对生产存储运行。
:::

它验证的是 port 契约，不是全部生产能力：数据库是否真的只落哈希、并发事务与唯一索引、真实
SSO、Redis / NATS / outbox 的跨副本投递，仍要单独检查。052 的 `test/multi-instance.test.mjs`
就是消息与多实例部分的参考验证。

### 5.5 错误码

| code | HTTP | 含义 |
| --- | --- | --- |
| `DELEGATION_INVALID_REQUEST` | 400 | 请求体 / scope / ttl 不合法 |
| `DELEGATION_INVALID_CREDENTIAL` | 401 | 缺少或伪造凭证 / 用户会话 |
| `DELEGATION_BINDING_MISMATCH` | 403 | 当前用户与凭证绑定用户不一致 |
| `DELEGATION_NOT_FOUND` | 404 | 未知端点 |
| `DELEGATION_REVOKED` | 409 | 已撤销或已轮换 |
| `DELEGATION_EXPIRED` | 410 | 已过期 |
| `DELEGATION_INTERNAL_ERROR` | 500 | 后端内部错误 |

自定义 store 建议直接 `throw new DelegationError(code)`；handler 也会按稳定 `{ code, message }` 形状识别来自另一份安装副本的错误。
适配器自测优先用 `@plingjs/delegation/testing`，不要只测 happy path。

## 6. 安全边界

- 文件 / 数据库只保存 token 哈希，不保存 bearer token。
- `introspect` 永不返回 token；响应、Surface、审计与事件都不含 token。
- `refresh` 立即失效旧 token，但保持 `sessionId / delegationId`，避免授权状态被悄悄换掉。
- `refresh` / `revoke` 绑定当前用户；跨用户返回 `DELEGATION_BINDING_MISMATCH`。
- SSE 事件按用户隔离并在写入 / 浏览器解析两侧做白名单。
- 事件流断开不会放宽权限；每次 Surface 调用前仍由 `introspect` 复核。
- 凭证控制台按钮没有 `v-tool`，页面 Agent 不能签发或撤销自己的权限。

## 7. 已知限制

- 文件锁与同步 IO 只适合本地案例，不适合生产并发。
- 追加日志没有压缩、序号、确认或断点续传；生产需要 outbox / 消息队列。
- 轮询有延迟；低延迟场景应使用真正 Pub/Sub。
- demo Cookie 没有服务端会话吊销、设备管理或刷新机制。
- 包不提供数据库 schema、分布式限流、审计落库或业务金额授权。
- 没有跨实例“业务写 + 凭证撤销”事务；真实系统需要业务后端参与。

## 8. 从案例迁移到企业

替换顺序建议：

1. `DelegationIdentity.resolve()` 接真实 SSO / session service；
2. `DelegationStore` 换成数据库事务实现，保留唯一索引与哈希约束；
3. `DelegationEventBus` 换成 Redis Pub/Sub、NATS 或 outbox；
4. 在网关 / Serverless 适配层调用 `createDelegationHandler()`；
5. 保留每次 Surface 调用前的 `introspect`，不要用 SSE 代替最终校验；
6. 加审计落库、分布式限流和监控。

页面开发者不需要理解这些。页面侧只需要：

```ts
const credential = await delegation.introspect(token);
const session = toSurfaceSession(credential);
```

这正是集成包的边界：**协议稳定、适配器可换、业务代码不动。**

生产部署的 Postgres schema、outbox、Redis 限流 / 重放、SSO 与两副本验收见
[`website/operations/deploy-to-production.md`](../../../website/operations/deploy-to-production.md)。
