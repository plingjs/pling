# 委托凭证（`@plingjs/delegation`）

`@plingjs/delegation` 是外部 Agent 接入的可选集成包。它固定委托凭证的契约、HTTP / SSE 语义和
浏览器客户端；数据库、消息系统与登录仍由企业提供。

::: tip 放在哪一层
`@plingjs/surface` 只认识已经验证过的 `SurfaceSession`。凭证签发、introspect、轮换、撤销和失效广播
不属于 Surface 内核，也不属于页面执行内核。
:::

## 安装与边界

```bash
pnpm add @plingjs/delegation @plingjs/surface
```

包提供：

- `DelegationStore` / `DelegationEventBus` / `DelegationIdentity` 三个 port；
- `createMemoryDelegationStore()` / `createMemoryDelegationEventBus()` 本地适配器；
- `createDelegationHandler()`：Web 标准 `Request → Response` HTTP / SSE handler；
- `createDelegationClient()`：浏览器 / 宿主侧客户端；
- `toSurfaceSession()`：安全视图到 `SurfaceSession` 的映射；
- `@plingjs/delegation/testing`：store / event bus 适配器一致性套件；
- 稳定错误码与事件白名单。

包**不提供**数据库 schema、Redis / NATS / outbox、SSO、租户规则、业务授权或审计落库。
仓库内的 `cases/053-node-delegation-production-ports` 提供 Postgres store / outbox 与 Redis
限流 / 防重放的参考适配器；企业可照抄，也可只实现相同 port。生产拓扑与验收见
[生产部署蓝图](/guide/production-deployment)。

## `createDelegationHandler(options)`

```ts
import { createDelegationHandler } from "@plingjs/delegation";

const handler = createDelegationHandler({
  store,
  events,
  identity,
});

const response = await handler.handle(request);
```

| 选项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `store` | `DelegationStore` | 必填 | 凭证生命周期 |
| `events` | `DelegationEventBus` | 必填 | 按用户广播失效事件 |
| `identity` | `DelegationIdentity` | 必填 | 解析当前用户；返回 `null` 即未登录 |
| `basePath` | `string` | `/delegation` | 端点根路径 |
| `instanceId` | `string` | `local` | 健康检查与 session 响应中的实例标识 |
| `now` | `() => number` | `Date.now` | 可注入时钟 |
| `heartbeatMs` | `number` | `15000` | SSE 心跳间隔；`0` 关闭 |
| `maxBodyBytes` | `number` | `32768` | POST JSON 上限 |

### 端点

| 方法 | 路径 | 身份 | 作用 |
| --- | --- | --- | --- |
| `GET` | `/health` | 否 | 返回 `{ ok, instance }` |
| `GET` | `/session` | 是 | 返回当前用户 / 过期时间 |
| `GET` | `/events` | 是 | SSE：`ready` / `ping` / `credential_revoked` |
| `POST` | `/issue` | 是 | 签发 token 与安全视图 |
| `POST` | `/introspect` | Bearer | 返回安全视图；不返回 token |
| `POST` | `/refresh` | 是 + Bearer | 轮换 token，旧 token 立即失效 |
| `POST` | `/revoke` | 是 + Bearer | 撤销并广播 |

成功响应为 `{ ok: true, ... }`，失败为：

```json
{
  "ok": false,
  "error": { "code": "DELEGATION_REVOKED", "message": "委托凭证已撤销或已轮换" }
}
```

## 三个 port

### `DelegationStore`

```ts
interface DelegationStore {
  issue(input: IssueDelegationInput): DelegationAwaitable<IssuedDelegation>;
  introspect(input: IntrospectDelegationInput): DelegationAwaitable<DelegationCredentialView>;
  refresh(input: RefreshDelegationInput): DelegationAwaitable<IssuedDelegation>;
  revoke(input: RevokeDelegationInput): DelegationAwaitable<DelegationCredentialView>;
}
```

允许同步或异步返回，方便文件适配器与数据库适配器共用契约。实现必须：

- 只保存 token 的 SHA-256 哈希；
- 把凭证绑定到 `userId / agentId / sessionId / scope`；
- `scope` 去重并保持首次出现顺序，再持久化与返回；
- 在 `refresh` 时立即失效旧 token，但保持 `sessionId / delegationId`；
- 对跨用户操作返回 `DELEGATION_BINDING_MISMATCH`；
- 对已撤销 / 已过期凭证 fail-closed。

### `DelegationEventBus`

```ts
interface DelegationEventBus {
  subscribe(userId: string, listener: (event: DelegationInvalidationEvent) => void): () => void;
  publish(event: DelegationInvalidationEvent): DelegationAwaitable<void>;
  close(): void;
}
```

单实例可用 `createMemoryDelegationEventBus()`；多实例应替换为 Redis Pub/Sub、NATS、Kafka 或
数据库 outbox。事件必须按 `userId` 隔离。

`publish()` 可以同步或异步；handler 会等待它，但把发布失败当作非致命通知失败。凭证状态已经由
`DelegationStore` 提交，下一次 introspect 仍会 fail-closed。生产实现应在 store 的同一数据库事务里
写凭证变化和 outbox 行，event bus 只负责唤醒 / 扇出，不是事实来源。

### `DelegationIdentity`

```ts
interface DelegationIdentity {
  resolve(context: {
    request: Request;
    setCookie(value: string): void;
  }): Promise<DelegationSessionView | null> | DelegationSessionView | null;
}

interface DelegationSessionView {
  userId: string;
  expiresAt: number;
}
```

企业在这里接真实 Cookie / JWT / SSO。`null` 表示未登录；不要返回演示用户。

## 适配器一致性套件

自写数据库 / Redis 适配器时，先跑与参考实现相同的生命周期检查：

```ts
import {
  assertDelegationEventBusConformance,
  assertDelegationStoreConformance,
  runDelegationStoreConformance,
} from "@plingjs/delegation/testing";

await assertDelegationStoreConformance(productionStore, {
  userIdPrefix: `conformance-${process.env.CI_RUN_ID}`,
});
await assertDelegationEventBusConformance(productionEvents);
```

`assertDelegationStoreConformance()` 会签发若干一次性凭证，检查：

- `issue → introspect` 不泄露 token / hash，scope 去重且顺序稳定；
- 两次签发不复用 token / credential / delegation / session id；
- `refresh` 换 token，但保持身份、scope 与过期时间；旧 token 立即失效；
- 跨用户 `refresh / revoke` 返回 `DELEGATION_BINDING_MISMATCH`，且不改变原凭证；
- `revoke` 立即失效，伪造 token 返回 `DELEGATION_INVALID_CREDENTIAL`，过期返回 `DELEGATION_EXPIRED`；
- 空 scope 等非法输入使用稳定错误码，而不是普通 `Error`。

`assertDelegationEventBusConformance()` 检查按用户隔离、未知字段剥离、取消订阅、坏事件过滤，
以及一个订阅者抛错不能阻塞其他订阅者。

```ts
const report = await runDelegationStoreConformance(productionStore);
if (!report.ok) {
  console.table(report.checks.filter((check) => !check.ok));
}
```

套件不依赖测试框架；`run*` 返回完整报告，`assert*` 在有失败时抛出带报告的
`DelegationConformanceError`。默认过期检查使用 1100ms TTL，可通过 `expiryTtlMs` /
`expiryWaitMs` 适配数据库时间精度。

::: warning 使用测试环境
套件没有删除 API，会留下一次性凭证。必须使用可丢弃的测试数据库 / 命名空间，不要对生产存储运行。
:::

它证明的是 **port 契约**，不是基础设施本身：不能替代对“数据库只存哈希”的落盘检查、并发事务 /
唯一索引测试、真实 SSO 身份验证，也不能证明 Redis / NATS / outbox 的跨副本投递。
后者需要像 052 的双实例测试那样单独做集成验证。

生产部署的 schema、outbox、Redis 限流 / 重放与两副本验收见
[生产部署蓝图](/guide/production-deployment)。

## `createDelegationClient(options)`

```ts
const client = createDelegationClient({ baseUrl: "/delegation" });

await client.ensureSession();
const issued = await client.issue({ agentId: "codex", scope: ["search_orders"] });
const view = await client.introspect(issued.token);
const rotated = await client.refresh(issued.token);
await client.revoke(rotated.token);

const connection = client.openEvents(
  (event) => markRevoked(event),
  (state) => updateStatus(state),
);
connection.close();
```

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `baseUrl` | `/delegation` | 端点根路径 |
| `fetch` | 全局 `fetch` | 注入测试 / 自定义传输 |
| `credentials` | `same-origin` | 跨域部署时由宿主显式调整 |
| `eventSource` | 浏览器 `EventSource` | 注入测试实现 |

客户端只接受后端返回的安全视图，并对 SSE 事件做白名单规整。`ensureSession()` 会合并并发请求。

## `toSurfaceSession(credential)`

```ts
const credential = await client.introspect(token);
const session = toSurfaceSession(credential);
```

映射结果：

```ts
{
  agentId,
  sessionId,
  userId,
  expiresAt,
  scope,
  delegationId,
  ...(revokedAt === undefined ? {} : { revokedAt })
}
```

`token`、`tokenHash` 或任何业务参数都不会进入这份对象。

## 错误码

| code | HTTP | 含义 |
| --- | --- | --- |
| `DELEGATION_INVALID_REQUEST` | 400 | 请求体 / scope / ttl 不合法 |
| `DELEGATION_INVALID_CREDENTIAL` | 401 | 缺少或伪造凭证 / 用户会话 |
| `DELEGATION_BINDING_MISMATCH` | 403 | 当前用户与凭证绑定用户不一致 |
| `DELEGATION_NOT_FOUND` | 404 | 未知端点 |
| `DELEGATION_REVOKED` | 409 | 已撤销或已轮换 |
| `DELEGATION_EXPIRED` | 410 | 已过期 |
| `DELEGATION_INTERNAL_ERROR` | 500 | 后端内部错误 |

自定义适配器可以 `throw new DelegationError(code)`。handler 也会按稳定的 `{ code, message }` 形状
识别来自另一份包副本的同类错误，避免因 `instanceof` 不同而误报 500。

## 安全默认值

- token 只由 `issue` / `refresh` 返回一次；安全视图与事件永不含 token；
- 所有凭证绑定用户、Agent、会话与 scope；
- 缺失、伪造、过期、撤销与跨用户凭证都 fail-closed；
- SSE 是提前通知，不是事实来源；每次 Surface 调用前仍应 `introspect`；
- 凭证控制按钮不属于 `v-tool`，页面 Agent 不能签发或撤销自己的权限。

完整双实例案例见 `cases/052-vue-delegation-package`。
