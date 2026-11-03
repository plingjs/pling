# 050 · 委托凭证撤销广播

这个案例在 049 的委托凭证生命周期之上补上**失效传播**：凭证被撤销或轮换后，同一用户的其它页面 / Agent 客户端不需要等下一次轮询，就能通过 SSE 立即把本地会话标记为失效。

```text
用户登录态
  → 后端签发短期 opaque credential
  → 外部 Agent 保存 token
  → 页面 / 传输层 introspect，得到安全视图
  → 安全视图映射成 SurfaceSession
  → 同时订阅 /delegation/events
  → revoke / refresh 广播 credential_revoked
  → 收到事件的页面立即 fail-closed
```

广播只是**加速失效通知**，不是唯一安全边界。案例仍保留每次 `describe` / `invoke` 前的 `introspect`：SSE 断开、重连中或事件丢失时，后端复核照样会拒绝已撤销凭证。

页面左侧仍是纯 Vue 工单业务；右侧是只供真人操作的凭证控制台。控制台没有 `v-tool`，页面 Agent 和外部 Agent 都不能自行签发、轮换或撤销凭证。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-050-vue-delegation-revocation dev
```

- 业务页：`http://localhost:5208/demo/`
- 凭证后端：`http://127.0.0.1:5209`

`.env.local` 不需要额外填写。Vite 会把同源 `/delegation` 代理到 `5209`，因此用户 Cookie 只属于 demo 页面自己的源。

## 手动验证

| 操作 | 预期 |
| --- | --- |
| 「签发委托」→「读取能力清单」 | Scope 为“读取 + 关闭工单”时，Surface 返回 5 个能力 |
| 等 SSE 显示「已连接」→ 点「模拟另一客户端撤销」 | 凭据状态立即变为「已撤销」，广播行出现撤销事件，不需要再点 Surface 调用 |
| 「暂停事件流」→ 重新签发 →「模拟另一客户端撤销」→「关闭所选工单」 | 事件流不更新；下一次调用前 introspect 兜底，返回 `SESSION_REVOKED`，业务不执行 |
| 「轮换 token」 | 当前页立即收到 `rotated` 广播；旧 token 失效，`sessionId` / `delegationId` 保持不变 |
| 「验证轮换前的旧 token」 | 返回 `DELEGATION_REVOKED` |
| 「恢复事件流」 | SSE 状态从「已暂停」回到「已连接」 |

## 文件地图

- `lib/delegation-store.mjs`：内存参考存储；token 只以 SHA-256 哈希保存。
- `lib/delegation-server.mjs`：Cookie 会话、issue / introspect / refresh / revoke，以及 `GET /delegation/events` SSE。
- `lib/delegation-events.mjs`：按 `userId` 隔离的进程内事件总线；接口刻意很小，便于替换成 Redis Pub/Sub、NATS 或 outbox。
- `demo/delegation/client.ts`：浏览器侧客户端、安全视图映射与 EventSource 订阅。
- `src/components/DelegationConsole.vue`：真人控制的凭证台、事件流暂停 / 恢复与 Surface 调用模拟。
- `test/`：存储、HTTP、事件总线、浏览器客户端、SSE 广播、Surface 联调与原有业务回归。

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。生产环境不要照抄内存 Map、demo Cookie 与进程内广播。
