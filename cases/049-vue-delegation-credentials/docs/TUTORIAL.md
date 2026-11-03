# 委托凭证生命周期

> 场景：后端验证完委托凭证之后，把可信结果交给 `@plingjs/surface`。
>
> 本案例不新增框架 API。它回答一个前置问题：**怎样传递可信结果，同时不让 token 进入协议。**

## 1. 介绍

Surface 内核只要一份已经验证过的 `SurfaceSession`：

```ts
interface SurfaceSession {
  agentId: string;
  sessionId: string;
  userId: string;
  expiresAt: number;
  scope: string[];
  delegationId?: string;
  revokedAt?: number;
}
```

它不解析 Cookie、JWT、OAuth token 或委托凭证。真实系统需要一层身份服务，把“这个 token 是谁、能做什么、何时失效”转换成这份对象。

049 就是这一层的本地参考实现：

```text
用户登录态
  → 后端签发 plg_dlg_… opaque token（只返回一次）
  → 服务端保存 token hash + 身份 / scope / 过期时间
  → Agent 带着 token 请求 introspect
  → 后端返回不含 token 的安全视图
  → 页面把它映射成 SurfaceSession
  → createSurface({ session }) 做 expose ∩ scope、过期、撤销与审计
```

### 这个案例改变了什么

业务页仍然来自 048：纯 Vue、本地 state、`v-tool` 声明动作。新增的是：

1. 一个本地凭证后端；
2. 一个只供真人操作的凭证控制台；
3. 一段把安全视图映射成 `SurfaceSession` 的客户端代码；
4. 一组证明 token 不进入 Surface / 审计的联调测试。

### 最重要的边界

- **原始 token 只在外部 Agent 与凭证后端之间流动。** 页面拿到的是已验证视图；Surface 拿到的是 `SurfaceSession`。
- **前端不信任客户端传来的 userId / sessionId / scope。** 这些字段由后端签发或在 introspect 时返回。
- **凭证控制必须由真人操作。** 控制台按钮没有 `v-tool`，Agent 没有代签发、代轮换、代撤销的工具。
- **Surface 不是身份服务。** 它负责协议边界；登录态、业务权限、持久化审计仍由后端负责。

## 2. 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-049-vue-delegation-credentials dev
```

打开 `http://localhost:5206/demo/`。

- 页面：`5206`
- 凭证后端：`5207`

Vite 把同源 `/delegation` 代理到 `5207`，用户会话 Cookie 因此只保存在 demo 页面自己的源下。

### 第一次验证

1. 右侧保持“读取 + 关闭工单”和“10 分钟”。
2. 点「签发委托」。状态应变为“有效”，facts 里出现 delegation / session id。
3. 点「读取能力清单」。事件区应显示 `describe / completed`，提示 5 个能力。
4. 选 `T-1001`，点「关闭所选工单」。左侧工单应关闭。
5. 点「轮换 token」，再点「验证轮换前的旧 token」。旧 token 应返回 `DELEGATION_REVOKED`。
6. 点「撤销」，再点「关闭所选工单」。应返回 `SESSION_REVOKED`，业务不再执行。

### 验证 scope 收敛

重新签发时把 scope 改成“只读搜索 / 筛选”，然后点「关闭所选工单」。Surface 返回 `CAPABILITY_NOT_EXPOSED`：

```text
站点 expose = [search_tickets, filter_*, close_ticket@ticket]
session.scope = [search_tickets, filter_*]
最终能力 = 交集 → close_ticket@ticket 不可见、不可调用
```

### 验证过期

重新签发时把有效期改成“10 秒”。等待状态变成“已过期”，再点「读取能力清单」。Surface 返回 `SESSION_EXPIRED`。

### 用 curl 验证后端

```bash
# 1. 取得 demo 用户会话 Cookie
curl -c /tmp/pling-049.cookie http://127.0.0.1:5207/delegation/session

# 2. 签发一份只读凭证，把 token 放在 shell 变量里（不写文件）
TOKEN=$(curl -sS -b /tmp/pling-049.cookie \
  -H 'content-type: application/json' \
  -d '{"agentId":"curl","scope":["search_tickets"]}' \
  http://127.0.0.1:5207/delegation/issue \
  | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).credential.token')

# 3. introspect：响应只有安全视图
curl -sS -X POST -H "authorization: Bearer $TOKEN" \
  http://127.0.0.1:5207/delegation/introspect

# 4. 轮换后旧 token 立即失效
NEW_TOKEN=$(curl -sS -b /tmp/pling-049.cookie -X POST \
  -H "authorization: Bearer $TOKEN" \
  http://127.0.0.1:5207/delegation/refresh \
  | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).credential.token')
curl -sS -X POST -H "authorization: Bearer $TOKEN" \
  http://127.0.0.1:5207/delegation/introspect
```

## 3. 详细功能

### 3.1 签发：身份与 scope 都由服务端收口

页面只提交 Agent 标识、期望 scope 与 TTL；`userId` 来自当前用户会话：

```ts
const issued = await client.issue({
  agentId: "codex-local",
  scope: ["search_tickets", "close_ticket@ticket"],
  ttlMs: 10 * 60_000,
});
```

后端做三件事：

1. 生成不可猜测的 `plg_dlg_…` token；
2. 生成 `delegationId` 与稳定的 `sessionId`；
3. 只保存 token 的 SHA-256 哈希与绑定信息。

签发响应只出现一次 token。之后所有 introspect / refresh / revoke 响应都不含 token 或哈希。

### 3.2 introspect：把 token 变成可信视图

```ts
const view = await client.introspect(issued.token);
const session = toSurfaceSession(view);
// { agentId, sessionId, userId, expiresAt, scope, delegationId }
```

安全视图不包含 token；`toSurfaceSession()` 只挑 Surface 认识的字段。这样即使业务组件、审计回调或聊天历史打印 session，也不会顺带泄露凭证。

### 3.3 轮换：换 secret，不换会话

```ts
const rotated = await client.refresh(issued.token);
```

轮换后：

- `token` 与 `credentialId` 变化；
- `delegationId / sessionId / userId / agentId / scope / expiresAt` 保持不变；
- 旧 token 立即返回 `DELEGATION_REVOKED`；
- Surface 的防重放桶仍按 `agentId + sessionId + userId` 识别为同一会话。

保存同一 `sessionId` 很重要：轮换只说明 secret 变了，不说明 Agent 变成了另一个会话。

### 3.4 撤销：本地 fail-closed，传输层也要复查

撤销后，控制台把 `revokedAt` 写入当前 `SurfaceSession`，下一次调用由 Surface 返回 `SESSION_REVOKED`：

```ts
applyCredential({ ...credential, revokedAt: Date.now() });
```

但如果凭证是在另一个标签页或后台撤销的，当前页面不一定立刻知道。生产传输层应在每次请求前重新 introspect，或者订阅后端的撤销广播。不要只在签发时验证一次。

### 3.5 scope：两层上限取交集

```ts
const surface = createSurface({
  registry,
  execute,
  expose: ["search_tickets", "filter_open", "close_ticket@ticket"], // 站点上限
  session: () => verifiedSession, // 本次委托上限
});
```

`close_ticket@ticket` 是折叠模板，允许这一族行内动作；具体目标仍由 `record` 指定。即使 session scope 里写了它，目标记录也必须存在于当前 registry。

### 3.6 限流、防重放与审计

本案例同时打开：

```ts
rateLimit: { maxRequests: 40, windowMs: 60_000 },
replay: { windowMs: 5 * 60_000 },
onAudit: (event) => events.value.push(event),
```

页面底部的“最近协议事件”只展示方法 / 能力、结果、错误码和耗时。测试会序列化 Surface 响应与全部审计事件，断言其中没有 token。

### 3.7 为什么凭证按钮没有 `v-tool`

签发和撤销本身就是高权限操作。让页面 Agent 能调用“签发委托”等于让它给自己扩权；让外部 Agent 能调用“撤销”则可以被用来打断别人的会话。因此控制台按钮只供真人点击：

```vue
<button type="button" @click="issue">签发委托</button>
```

没有 `v-tool` 就没有动作 id，不会进入 `describe()`，也不会有执行路径。

## 4. API 参考

### `createDelegationStore(options)`

```ts
const store = createDelegationStore({
  now?: () => number,
  ttlMs?: number,      // 默认 10 分钟
  maxTtlMs?: number,   // 默认 1 小时
});
```

| 方法 | 作用 | 返回 |
| --- | --- | --- |
| `issue({ userId, agentId, scope, ttlMs? })` | 签发 token 与绑定 | `{ token, ...safeView }` |
| `introspect({ token })` | 验证并读取安全视图 | `DelegationCredentialView` |
| `refresh({ token, userId })` | 轮换 token，旧 token 失效 | `{ token, ...safeView }` |
| `revoke({ token, userId })` | 撤销凭证 | 含 `revokedAt` 的安全视图 |

错误码：

- `DELEGATION_INVALID_REQUEST`：请求字段 / scope / TTL 非法；
- `DELEGATION_INVALID_CREDENTIAL`：token 缺失、格式错误或不存在；
- `DELEGATION_EXPIRED`：已过期；
- `DELEGATION_REVOKED`：已撤销或已轮换；
- `DELEGATION_BINDING_MISMATCH`：跨用户刷新 / 撤销。

### HTTP 端点

| 方法 | 路径 | 认证 | 说明 |
| --- | --- | --- | --- |
| `GET` | `/delegation/health` | 无 | 健康检查 |
| `GET` | `/delegation/session` | demo Cookie | 取得 / 创建本地用户会话 |
| `POST` | `/delegation/issue` | Cookie | 签发委托 |
| `POST` | `/delegation/introspect` | Bearer token | 返回安全视图 |
| `POST` | `/delegation/refresh` | Cookie + Bearer | 轮换 token |
| `POST` | `/delegation/revoke` | Cookie + Bearer | 撤销凭证 |

所有响应都带 `cache-control: no-store`。除签发 / 轮换成功响应外，其它响应都不返回 token。

### 浏览器客户端

```ts
const client = createDelegationClient({ baseUrl: "/delegation" });
await client.ensureSession();
const issued = await client.issue({ agentId, scope, ttlMs });
const view = await client.introspect(issued.token);
await client.refresh(issued.token);
await client.revoke(issued.token);
```

`ensureSession()` 会合并并发请求，避免页面挂载与用户点击同时创建两个用户会话。

## 5. 安全边界

- **token 哈希存储**：参考后端只保存 SHA-256；比较使用恒定时间比较。
- **服务端生成会话标识**：`sessionId` 不接受客户端伪造，轮换也保持不变。
- **跨用户拒绝**：refresh / revoke 同时要求 Cookie 用户与凭证绑定用户一致。
- **Surface 只收安全视图**：token 不进入请求、响应、审计、聊天或 DOM。
- **接口不可由 Agent 调用**：凭证控制按钮没有 `v-tool`。
- **双层 scope**：即使凭证请求了某个能力，站点 `expose` 仍可把它裁掉；反之亦然。
- **全部 fail-closed**：凭证缺失、过期、撤销、越权都在 executor 之前拒绝。

## 6. 已知限制

- 存储是单进程内存 `Map`，重启即失效；生产需要数据库 / Redis 与清理策略。
- 用户会话是 demo Cookie，不是真实登录、SSO 或 mTLS；生产必须接身份服务。
- 没有撤销广播：另一个标签页撤销后，当前页要等下一次 introspect 才更新。
- 限流与防重放仍是单个 Surface 实例内的状态；多副本部署需要共享存储。
- 没有租户级、金额级或业务对象级授权；这些必须由真实后端判断。
- token 是 bearer credential；没有 DPoP、mTLS 或发送方约束。泄露后只能靠短期 TTL 和撤销降低影响。
- 凭证轮换不会延长会话；`expiresAt` 保持不变。需要续期时应重新签发并重新走授权策略。

## 7. 测试与验证

```bash
pnpm --filter @plingjs/case-049-vue-delegation-credentials test
pnpm --filter @plingjs/case-049-vue-delegation-credentials typecheck
pnpm --filter @plingjs/case-049-vue-delegation-credentials build
```

测试覆盖：

1. 存储层签发、introspect、到期、轮换、撤销、跨用户绑定；
2. HTTP 层 Cookie + Bearer、旧 token 失效、跨用户拒绝、缺 token fail-closed；
3. 浏览器客户端并发 `ensureSession()` 去重与安全视图映射；
4. Surface 联调：可用、scope 越权、过期、撤销、限流、防重放；
5. 序列化 Surface 响应与审计事件，断言不含 token；
6. 048 原有工单业务与 Agent 连续操作不回归。

## 8. 生产落地清单

1. 用真实登录态替换 demo Cookie，并由后端签发凭证。
2. 把凭证哈希与会话绑定存进共享存储，设置 TTL 清理。
3. 每次传输请求前 introspect，或订阅撤销事件；不要缓存到过期后仍信任。
4. 把 `sessionId`、`delegationId`、用户、Agent、能力、结果写入正式审计。
5. 业务授权、限额、租户边界与原子写操作放在业务后端，不放进 Surface。
6. 给凭证接口加独立的管理员 / 用户权限，不要与普通页面动作共用 allowlist。
