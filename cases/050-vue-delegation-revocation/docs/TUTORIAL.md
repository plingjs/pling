# 委托凭证撤销广播

> 场景：委托凭证被撤销后，其他正在使用它的客户端怎样尽快知道。
>
> 本案例不新增 Surface 协议方法；它处理撤销事件的传播与失效边界。

## 1. 介绍

049 已经证明：外部 Agent 可以拿一份短期委托凭证，由页面通过 `introspect` 得到可信视图，再映射成 `SurfaceSession` 交给 `@plingjs/surface`。

但仅靠“每次调用前复核”还有两个问题：

1. 用户撤销凭证后，另一个标签页、另一个 Agent 客户端可能仍显示“有效”，直到下一次调用；
2. 轮换 token 时，旧 token 的使用者可能不知道已经被替换。

050 增加一条服务端到客户端的安全事件通道：

```text
用户登录态
  → 后端签发 plg_dlg_… opaque token（只返回一次）
  → 服务端保存 token 哈希与 user / agent / session / scope / expiry
  → 页面订阅 GET /delegation/events（SSE）
  → Agent 使用 Bearer token introspect，得到不含 token 的安全视图
  → 安全视图映射成 SurfaceSession
  → revoke / refresh 发布 credential_revoked
  → 当前页立即把 SurfaceSession 标记成 revoked
  → 下一次 describe / invoke 在 executor 之前 fail-closed
```

### 广播不是信任来源

SSE 只负责**更快地通知失效**。真正的安全判断仍在后端：

- 每次 Surface 调用前，页面仍用当前 token 做一次 `introspect`；
- SSE 断开、重连、丢事件时，撤销仍会在下一次调用被后端发现；
- 收到广播不等于获得了新权限，只意味着“本地可以更早停止信任这份会话”。

这也是案例同时保留两条路径的原因：**即时广播 + 请求前复核**。二者不是替代关系。

### 业务页与控制台

- 左侧工单页来自 048：纯 Vue、本地 state、用 `v-tool` 声明动作；
- 右侧凭证控制台只供真人操作，按钮没有 `v-tool`；
- 浏览器侧只把后端返回的 credential 安全视图映射成 `SurfaceSession`；
- token 不进入 Surface 请求、响应、审计事件或 DOM。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-050-vue-delegation-revocation dev
```

打开 `http://localhost:5208/demo/`。

- 业务页：`5208`
- 凭证后端：`5209`

`dev` 会同时启动 Vite 与参考后端。Vite 把同源 `/delegation` 代理到 `5209`，所以浏览器请求看起来始终是：

```text
http://localhost:5208/delegation/*
```

用户 Cookie 由浏览器自动携带，不需要手写 JWT，也不会跨到其它源。

### 第一次验证

1. 右侧保持「读取 + 关闭工单」和「10 分钟」。
2. 等状态行出现 `SSE：已连接`。
3. 点「签发委托」。状态变为「有效」，facts 中出现 delegation / session id。
4. 点「读取能力清单」。应显示 `describe / completed`，能力数为 5。
5. 选 `T-1001`，点「关闭所选工单」。左侧工单应变为已关闭。
6. 点「模拟另一客户端撤销」。模拟的后端请求成功后，SSE 应立刻广播；当前页状态马上变为「已撤销」，广播行出现 `撤销 · …`。
7. 再点「关闭所选工单」。Surface 应返回 `SESSION_REVOKED`，业务不再执行。

### 验证断流兜底

这是本案例最重要的对照实验：

1. 重新签发一份凭证。
2. 点「暂停事件流」，确认 `SSE：已暂停`。
3. 点「模拟另一客户端撤销」。页面不会即时变红，因为事件流已断开。
4. 点「关闭所选工单」。
5. 调用前的 introspect 会发现凭证已撤销，返回 `SESSION_REVOKED`；工单不变。

这说明广播失效时，安全边界仍成立，只是发现得更晚。

### 验证轮换广播

1. 重新签发凭证，保持 SSE 已连接。
2. 点「轮换 token」。
3. 当前页会收到旧 credential 的 `rotated` 广播，并切换到新 token；旧 token 的使用者立即失效。
4. 点「验证轮换前的旧 token」，应返回 `DELEGATION_REVOKED`。
5. `sessionId`、`delegationId` 保持不变，说明轮换的是 bearer secret，不是业务会话身份。

## 3. 工作原理

### 3.1 事件总线按用户隔离

参考后端没有把事件发给“所有连接”，而是按登录用户隔离：

```js
const unsubscribe = events.subscribe(session.userId, (event) => {
  writeSse(res, "credential_revoked", event);
});
```

撤销时：

```js
events.publish({
  type: "credential_revoked",
  reason: "revoked",
  at: now(),
  credentialId: credential.credentialId,
  delegationId: credential.delegationId,
  sessionId: credential.sessionId,
  userId: credential.userId,
  agentId: credential.agentId,
});
```

订阅者收到的是一个**安全事件**：只有关联 id、原因与时间，没有 token、token 哈希、业务参数或响应正文。

单个订阅连接抛错 / 断开不会影响其它订阅者，也不会让 revoke 请求失败。这是事件总线在 `lib/delegation-events.mjs` 里的职责。

### 3.2 SSE 连接

`GET /delegation/events` 返回 `text/event-stream`，先发一条 `ready`，之后：

- 每 15 秒发 `ping`，让中间代理知道连接还活着；
- 撤销 / 轮换时发 `credential_revoked`；
- 连接关闭时清理订阅、心跳与响应。

浏览器侧使用原生 `EventSource`：

```ts
const connection = client.openEvents(
  (event) => {
    if (credential.value?.credentialId === event.credentialId) {
      applyCredential({ ...credential.value, revokedAt: event.at });
    }
  },
  (state) => {
    eventState.value = state;
  },
);

// 组件卸载或用户暂停事件流时
connection.close();
```

`EventSource` 会自动重连。案例把状态暴露为：

```ts
type DelegationEventState = "connecting" | "open" | "reconnecting" | "closed" | "unavailable";
```

`unavailable` 表示当前运行环境没有 `EventSource`，而不是“没有撤销事件”。

### 3.3 浏览器侧白名单

SSE 的 `data` 是外部输入，客户端不能直接信任。`openEvents()` 会：

1. 解析 JSON；
2. 校验 `type / reason / at / credentialId / delegationId / sessionId / userId / agentId`；
3. 只把白名单字段交给回调。

因此即使后端或代理误塞了 `token` 字段，它也不会进入页面状态、日志或 UI。

### 3.4 为什么还需要 introspect

SSE 是有状态长连接，可能遇到：

- 页面刚打开，事件流还没连上；
- 代理超时或网络切换；
- 服务端重启；
- 用户主动暂停；
- 事件在传输中丢失。

所以每次 `describe` / `invoke` 前仍调用 `syncSessionFromBackend()`：

```ts
await syncSessionFromBackend();
const response = await surface.handle(request);
```

它用当前 token 调 `introspect`，把后端最新的 `revokedAt` / `expiresAt` 写回 `SurfaceSession`。如果后端已撤销，Surface 在 executor 之前拒绝。

**原则：事件流优化时效，introspect 负责最终事实。**

### 3.5 事件与 Surface 的职责边界

```text
凭证服务：签发、轮换、撤销、广播失效
页面适配层：订阅事件、introspect、映射 SurfaceSession
Surface：检查 session、scope、过期、撤销、限流、重放、审计
业务执行器：真正执行业务动作
```

Surface 不负责：

- 调用登录服务；
- 解析 Cookie / JWT；
- 签发 token；
- 决定谁能撤销凭证；
- 把广播事件当成新的授权来源。

## 4. API 参考

### 4.1 事件总线

```js
const hub = createDelegationEventHub();

const unsubscribe = hub.subscribe(userId, (event) => {});
hub.publish(event);
unsubscribe();
hub.close();
hub.size();
```

约束：

- `userId` 必须是字符串；
- 同一个用户可以订阅多次；
- `close()` 后不再接收新订阅与事件；
- 单个 listener 抛错会被隔离。

### 4.2 SSE 端点

| 方法 | 路径 | 认证 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/delegation/events` | demo Cookie | 建立事件流 |

事件名与数据：

| event | data | 说明 |
| --- | --- | --- |
| `ready` | `{ userId, at }` | 连接建立 |
| `ping` | `{ at }` | 心跳 |
| `credential_revoked` | 安全事件对象 | 撤销或轮换 |

`credential_revoked` 的字段：

```ts
interface DelegationInvalidationEvent {
  type: "credential_revoked";
  reason: "revoked" | "rotated";
  at: number;
  credentialId: string;
  delegationId: string;
  sessionId: string;
  userId: string;
  agentId: string;
  replacedBy?: string; // 仅 rotated
}
```

### 4.3 浏览器客户端

```ts
const client = createDelegationClient({ baseUrl: "/delegation" });

const connection = client.openEvents(onEvent, onState);
connection.close();
```

`openEvents` 默认使用全局 `EventSource`；测试或宿主环境可以注入 `eventSource`。连接使用 `{ withCredentials: true }`，以便同源 Cookie 随请求发送。

客户端仍提供：

```ts
await client.ensureSession();
const issued = await client.issue({ agentId, scope, ttlMs });
const view = await client.introspect(issued.token);
const rotated = await client.refresh(issued.token);
const revoked = await client.revoke(issued.token);
```

### 4.4 凭证控制台

控制台按钮只调用普通 `@click`，没有 `v-tool`。因此：

- 页面内 Agent 看不到“签发 / 轮换 / 撤销”动作；
- 外部 Agent 也不能通过 Surface 给自己扩权或撤销别人的凭证；
- 控制台是真人权限管理入口，不是业务动作。

## 5. 安全边界

- **token 只出现一次**：issue / refresh 成功响应返回 token；之后只有安全视图。
- **token 哈希存储**：参考存储只保存 SHA-256，并使用恒定时间比较。
- **服务端生成身份字段**：`sessionId` / `delegationId` / `userId` 不接受客户端伪造。
- **广播不含 token**：事件只含关联 id、原因、时间与 `replacedBy`。
- **按用户隔离**：用户 A 不会收到用户 B 的凭证事件。
- **跨用户拒绝**：refresh / revoke 同时要求 Cookie 用户与凭证绑定用户一致。
- **Surface 行为不变**：凭证缺失、过期、撤销、scope 越权全部 fail-closed。
- **双层 scope**：凭证 scope 与页面 `expose` 取交集，任一侧都不能单独扩权。
- **事件不是授权**：收到广播只会让本地更早失效，不会新增能力。

## 6. 已知限制

- 事件总线是单进程内存实现；多副本需要 Redis Pub/Sub、NATS、Kafka 或数据库 outbox。
- 用户会话仍是 demo Cookie，不是真实登录、SSO、OAuth 或 mTLS。
- 凭证与会话仍是内存 `Map`，重启即失效；生产需要持久化、索引与清理。
- SSE 是单向通知，不保证跨网络严格投递；最终事实仍由 introspect 确认。
- 没有事件序号、断点续传或 replay；断流期间发生变化时，靠下一次 introspect 收敛。
- 轮换只替换 bearer secret，不延长 `expiresAt`；需要续期时应重新签发并重新走授权策略。
- 没有 DPoP、mTLS 或发送方约束；token 泄露只能靠短期 TTL、撤销与后端审计降低影响。
- 限流与防重放仍是单个 Surface 实例状态；多副本需要共享存储。
- 审计还没有正式落库；当前只保留最近协议事件的元数据。

## 7. 测试与验证

```bash
pnpm --filter @plingjs/case-050-vue-delegation-revocation test
pnpm --filter @plingjs/case-050-vue-delegation-revocation typecheck
pnpm --filter @plingjs/case-050-vue-delegation-revocation build
```

测试覆盖：

1. 存储层签发、introspect、到期、轮换、撤销与跨用户绑定；
2. HTTP 层 Cookie + Bearer、旧 token 失效、跨用户拒绝、缺 token fail-closed；
3. 事件总线用户隔离、退订与 listener 异常隔离；
4. 浏览器客户端并发 `ensureSession()` 去重、安全视图映射、EventSource 状态与事件白名单；
5. SSE 撤销广播：同用户两个订阅者都收到、事件不含 token；
6. SSE 轮换广播：旧 credential 收到 `rotated`，`replacedBy` 指向新 credential；
7. Surface 联调与原有工单 Agent 流程不回归。

## 8. 生产落地清单

1. 用真实登录态替换 demo Cookie，并由后端签发短期委托凭证。
2. 把凭证哈希、会话绑定、撤销记录放进共享存储。
3. 用共享 Pub/Sub 或 outbox 广播撤销 / 轮换事件；按租户与用户隔离。
4. 给事件加序号与过期时间；客户端断线重连后用 introspect 对齐最终状态。
5. 每次 Surface 调用前仍做后端复核，不能只信本地 SSE 状态。
6. 把签发、轮换、撤销、调用与拒绝写入正式审计；记录关联 id，不记录 token。
7. 为凭证管理接口设置独立权限与限流，不要和普通页面动作共用 allowlist。
