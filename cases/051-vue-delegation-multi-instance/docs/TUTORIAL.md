# 委托凭证多实例方案

> 场景：委托凭证的生命周期从单进程演示走向多实例部署。
>
> 本案例不是新的 Surface 协议方法，也不是前端适配能力。它回答：**哪些状态必须共享，哪些东西不应该进入核心框架？**

## 1. 介绍

049 做了委托凭证的签发、introspect、轮换和撤销；050 做了单进程内的 SSE 失效广播。真实上线时还会遇到：

- 凭证服务有两台以上机器；
- 用户 A 在实例 1 撤销，实例 2 仍有可能收到调用；
- 服务重启后，凭证与撤销记录不能凭空消失；
- 用户 Cookie 不能让每个实例各发一个不同的用户；
- 事件总线不能依赖某一个进程的内存。

051 用两个真实 Node 进程证明这些边界：

```text
浏览器 5210
  ├─ /delegation-a → 实例 A 5211
  └─ /delegation-b → 实例 B 5212
          │                 │
          └──── .data ──────┘
              credentials.json   token 哈希 / scope / expiry / revokedAt
              events.jsonl       credential_revoked 日志
```

### 它不是核心框架新增依赖

这个案例刻意把实现放在 `cases/`：

- `@plingjs/surface` 仍然只认识已验证的 `SurfaceSession`；
- 核心包不知道数据库、Redis、SSO 或文件目录；
- 页面开发者仍然只写业务页面 + `<AgentDock />`；
- 只有需要“外部 Agent + 多实例部署”的平台团队才需要接入这一层。

案例验证稳定后，可以把接口、错误语义、SSE 客户端和 conformance tests 提炼成可选的官方集成包；具体存储与登录永远由企业后端提供。

### 本案例改变的四件事

1. **凭证存储共享**：每个实例每次操作都读取同一份持久化状态。
2. **用户会话共享**：两个实例用同一 secret 验证签名 Cookie。
3. **事件跨进程**：撤销 / 轮换写入追加日志，另一实例轮询后广播。
4. **调用前复核不取消**：SSE 只是更快的通知，`introspect` 仍是最终事实。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-051-vue-delegation-multi-instance dev
```

打开 `http://localhost:5210/demo/`。

- 页面：`5210`
- 实例 A：`5211`
- 实例 B：`5212`

Vite 把同源 `/delegation-a`、`/delegation-b` 分别代理到两个实例。这样浏览器只看到一个源，Cookie 不会跨域，也不需要前端知道真实后端地址。

启动时会在案例目录下创建 `.data/`。它是本地参考数据目录，已在 `.gitignore` 中排除。

## 3. 手动验证

### 3.1 共享会话

页面加载后应显示：

```text
共享会话  A = B · 同一用户
SSE：A 已连接 · B 已连接
```

这说明 A 先签发签名 Cookie，B 用同一 secret 认出了同一个用户。页面初始化必须按顺序做：

```ts
const first = await clients.A.ensureSession();
const second = await clients.B.ensureSession();
```

不要并行请求两个实例的 `/session`。两边都看不到 Cookie 时，会各自签发一个不同的用户；这是多实例 demo 中很容易踩的竞态。

### 3.2 A 签发，B 调用

1. 保持「本次 API 实例」为 A，点「签发委托」。
2. 切到实例 B。
3. 选 `T-1001`，点「关闭所选工单」。

预期：工单关闭，提示为“实例 B invoke 成功”。这证明 B 读取到了 A 写入的同一份凭证状态，而不是靠 A 的内存缓存。

### 3.3 跨实例撤销

1. 保持 API 实例 B；此时按钮显示「在实例 A 撤销」。
2. 点击它。
3. 观察状态立即变成「已撤销」，广播行出现 `A · 撤销` 或 `B · 撤销`。
4. 再点「关闭所选工单」。

预期：返回 `SESSION_REVOKED`，T-1002 不会关闭。

为什么广播来源可能是 A 或 B？因为 A 会立即在本地分发事件，B 会在下一次共享日志轮询时收到同一事件；两个 SSE 都到页面后，状态已经是幂等的，只更新“最后来源”。

### 3.4 断流兜底

1. 重新签发一份凭证。
2. 暂停事件流。
3. 在另一个实例撤销。
4. 再调用 `describe` / `invoke`。

预期：页面不会立即收到广播，但调用前的 introspect 会从共享存储读到 `revokedAt`，返回 `SESSION_REVOKED`。

### 3.5 持久化与重启

浏览器只把 token 放在当前页面内存里，刷新页面不会自动恢复 token。要验证“服务重启后凭证和撤销仍在”，看自动化测试：

```bash
pnpm --filter @plingjs/case-051-vue-delegation-multi-instance test
```

- `test/shared-store.test.mjs`：新实例重新打开同一个文件，仍能读取撤销结果；
- `test/multi-instance.test.mjs`：A/B 两个 HTTP 进程共享会话、共享凭证、跨进程广播。

## 4. 原理

### 4.1 共享凭证存储

文件版 store 把所有变更放在同一把文件锁里，并用临时文件 + rename 原子替换：

```js
withFileLock(filePath, () => {
  const state = readState(filePath);
  const result = run(state);
  writeState(filePath, state);
  return result;
});
```

记录只保存：

```ts
{
  credentialId,
  delegationId,
  sessionId,
  tokenHash,   // SHA-256(token)
  userId,
  agentId,
  scope,
  issuedAt,
  expiresAt,
  revokedAt
}
```

原始 token 只在签发 / 轮换响应中出现一次，不写入文件。

生产替换时，核心约束不变：

- 以 token hash 建唯一索引；
- 轮换用事务把旧记录标记 revoked、插入新记录；
- 撤销用事务写 `revokedAt`；
- 读取时必须看到最新已提交状态；必要时加行锁 / 乐观版本号。

### 4.2 跨进程事件日志

每个实例启动时把事件文件偏移量放到文件尾部，之后：

```text
publish(event)
  → append events.jsonl
  → 本实例立即分发给 SSE

另一个实例每 50ms
  → 读取新增字节
  → 按 _eventId 去重
  → 按 userId 分发给本地 SSE
```

事件写入前会被白名单规整，只保留：

```ts
type: "credential_revoked"
reason: "revoked" | "rotated"
at: number
credentialId / delegationId / sessionId / userId / agentId
replacedBy? // 仅轮换
```

token、token hash、业务参数与响应正文不会进入日志。

生产替换时：

- Redis Pub/Sub / NATS 适合低延迟广播；
- 数据库 outbox 适合要可靠投递、可重放、可审计的场景；
- 需要事件序号、重连补偿和积压清理；
- 消费端仍应在调用前 introspect，避免“收到旧事件就当作最终状态”。

### 4.3 共享签名会话

本地参考实现不是共享 session 表，而是无状态签名 Cookie：

```text
payload = base64url({ sub: userId, exp })
cookie  = payload + "." + HMAC-SHA256(payload, sharedSecret)
```

两个实例共享同一 secret，因此都能验证同一个 Cookie；篡改 payload 或签名会被拒绝，过期也会被拒绝。

生产替换时使用真实登录态、SSO、session service 或网关注入的身份。框架不需要知道这些细节，只需要最终拿到可信的 `userId`。

### 4.4 为什么仍然要 introspect

SSE 可能延迟、断线、丢事件，服务端也可能重启。每次 `describe` / `invoke` 前仍执行：

```ts
await syncSessionFromBackend();
const response = await surface.handle(request);
```

`syncSessionFromBackend()` 用当前 token 向所选实例 introspect，把最新状态映射回 `SurfaceSession`。因此：

- SSE 正常：页面更早变红；
- SSE 异常：后端复核仍会 fail-closed。

## 5. API 参考

### 5.1 `createSharedDelegationStore(options)`

```ts
const store = createSharedDelegationStore({
  filePath: "/shared/credentials.json",
  ttlMs: 10 * 60_000,
  maxTtlMs: 60 * 60_000,
  now?: () => number,
});
```

提供与 `createDelegationStore` 相同的 `issue / introspect / refresh / revoke / size` 方法，但每次操作读写共享文件。

### 5.2 `createSharedFileDelegationEventBus(options)`

```ts
const bus = createSharedFileDelegationEventBus({
  filePath: "/shared/events.jsonl",
  pollMs: 50,
});

bus.subscribe(userId, listener);
bus.publish(event);
bus.close();
```

`publish` 会把事件追加到日志并立即分发给本实例；其它实例通过轮询读取。

### 5.3 `createSignedSessionCookie(options)`

```ts
const session = createSignedSessionCookie({
  secret: process.env.DELEGATION_SESSION_SECRET,
  ttlMs: 8 * 60 * 60_000,
});

const user = session.read(req.headers.cookie);
const current = session.ensure(req, res);
```

secret 至少 16 个字符。演示环境的默认 secret 只用于本地；生产必须由密钥管理系统提供。

### 5.4 服务端选项

```ts
listenDelegationServer({
  port: 5211,
  instanceId: "A",
  store,
  events,
  sessionSecret,
});
```

`/delegation/health` 与 `/delegation/session` 会返回实例 id，便于双实例 demo 观察请求落到哪一边。

## 6. 安全边界

- **共享文件不含 bearer token**：只有 token hash。
- **Cookie 有签名与过期**：不同 secret、篡改或过期都拒绝。
- **跨用户拒绝**：refresh / revoke 会校验 Cookie 用户与凭证绑定用户一致。
- **事件按 userId 隔离**：日志可以共享，但订阅者只收到自己用户的事件。
- **事件白名单**：额外字段在写入前被剥离。
- **Surface 不变**：会话缺失、过期、撤销、scope 越权仍在 executor 之前拒绝。
- **凭证控制只给真人**：控制台按钮没有 `v-tool`。
- **SSE 不是最终事实**：每次调用前仍 introspect。

## 7. 已知限制

- 文件锁 + 同步 IO 只适合本地演示，不适配真实并发量与多机共享。
- 追加日志没有压缩、序号、确认机制和断点续传；生产需要 outbox / 消息队列。
- 轮询有几十毫秒延迟；对低延迟有要求时应使用真正 Pub/Sub。
- demo 签名 Cookie 没有服务端会话吊销、设备管理或刷新机制。
- 没有真实 SSO、租户、业务金额授权、审计落库与分布式限流。
- 没有跨实例的原子“业务写 + 凭证撤销”事务；真实系统需要业务后端参与。
- 文件损坏、锁残留和磁盘满只有最小防护；生产必须有数据库约束与告警。

## 8. 测试

```bash
pnpm --filter @plingjs/case-051-vue-delegation-multi-instance test
pnpm --filter @plingjs/case-051-vue-delegation-multi-instance typecheck
pnpm --filter @plingjs/case-051-vue-delegation-multi-instance build
```

测试覆盖：

1. 共享商店的跨实例读取、轮换、撤销与重启后状态；
2. 共享文件不含明文 token；
3. 签名 Cookie 的跨实例识别、篡改、过期；
4. 跨进程事件日志的用户隔离与字段白名单；
5. A / B 两个 HTTP 实例的共享会话、跨实例 introspect、SSE 撤销；
6. B 使用 A 的 Cookie 轮换，旧 token 在 A 立即失效；
7. 既有工单业务与页面 Agent 流程不回归。

## 9. 生产落地与框架提炼

推荐顺序：

1. 用 Postgres / MySQL / Redis 实现企业自己的 `DelegationStore`；
2. 用 Redis Pub/Sub、NATS 或 outbox 实现 `RevocationBus`；
3. 用真实 SSO / session service 替换 demo Cookie；
4. 加数据库事务、分布式限流、审计落库和监控；
5. 等接口与失败语义稳定后，把契约、浏览器 SSE 客户端和 conformance tests 提炼成可选 `@plingjs/delegation` 集成包。

不进入核心包的东西：具体数据库 schema、Redis 客户端、企业登录、租户规则、业务授权和部署配置。

这样，页面开发者不需要理解这套后端；平台团队只需要实现三个 port：`store`、`bus`、`identity`。
