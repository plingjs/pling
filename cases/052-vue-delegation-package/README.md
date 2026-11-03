# 052 · 委托凭证集成包

051 用两个独立进程证明了多实例语义；052 回答下一件事：**哪些稳定部分应该从案例提炼成可复用包，哪些必须留给企业？**

```text
页面 5213
  ├─ /delegation-a → 实例 A 5214
  └─ /delegation-b → 实例 B 5215
          │                 │
          └──── .data ──────┘
              credentials.json   token 哈希 / scope / expiry / revokedAt
              events.jsonl       credential_revoked 日志

@plingjs/delegation  契约 / 内存适配器 / Web HTTP+SSE / 浏览器客户端 / SurfaceSession 映射
案例适配器           文件 store / 文件事件日志 / 签名 Cookie
```

## 这个案例验证什么

- 页面与 Node 服务不再复制委托凭证的 HTTP 路由、错误码、SSE 帧和事件白名单；
- `@plingjs/delegation` 只依赖 Web 标准和 `@plingjs/surface`，不包含数据库、Redis、SSO；
- 企业只实现三个 port：`DelegationStore`、`DelegationEventBus`、`DelegationIdentity`；
- 两个 Node 实例仍共享凭证状态与签名会话，A 撤销后 B 的 SSE 与下一次调用同时失效；
- 文件 store 通过 `@plingjs/delegation/testing` 的生命周期一致性检查，企业换数据库时可复用；
- token 不出现在安全视图、事件、Surface 或审计里。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-052-vue-delegation-package dev
```

- 业务页：`http://localhost:5213/demo/`
- 凭证实例 A：`http://127.0.0.1:5214`
- 凭证实例 B：`http://127.0.0.1:5215`

数据目录是 `cases/052-vue-delegation-package/.data`，已加入 `.gitignore`。不要提交里面的内容。

## 手动验证

| 操作 | 预期 |
| --- | --- |
| 打开页面 | 共享会话显示 A / B 是同一用户，两条 SSE 已连接 |
| 保持实例 A，签发委托 | 由 A 签发并 introspect 成功 |
| 切到实例 B，关闭 T-1001 | B 读到同一份共享凭证并关闭工单 |
| 在另一实例撤销 | A/B 至少一条 SSE 到达，当前会话立即失效 |
| 再调用关闭工单 | 返回 `SESSION_REVOKED`，业务不执行 |
| 暂停事件流后再撤销 | 下一次调用仍由所选实例的 introspect 兜底拒绝 |

SSE 与双进程行为由 `test/multi-instance.test.mjs` 自动覆盖，不依赖浏览器。

## 文件地图

- `lib/delegation-server.mjs`：Node `http` → Web `Request` 的薄适配器；路由、SSE、错误码全部调用 `@plingjs/delegation`。
- `lib/delegation-store.mjs`：文件共享 store，实现 `DelegationStore` port。
- `lib/delegation-events.mjs`：文件追加日志事件总线，实现 `DelegationEventBus` port。
- `lib/session-cookie.mjs`：共享 secret 的签名 Cookie，实现 `DelegationIdentity` port。
- `src/components/DelegationConsole.vue`：直接使用包里的客户端与 SurfaceSession 映射。
- `test/multi-instance.test.mjs`：A/B 双进程、共享会话、跨进程 SSE 与 fail-closed。
- `test/conformance.test.mjs`：文件 store 跑 `@plingjs/delegation/testing` 的适配器不变量。

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)；包 API 见
[`packages/delegation/README.md`](../../packages/delegation/README.md) 与文档站的委托凭证参考页。

## 生产替换点

| 本案例 | 生产建议 |
| --- | --- |
| `.data/credentials.json` + 文件锁 | Postgres / MySQL / Redis 事务存储 |
| `.data/events.jsonl` + 轮询 | Redis Pub/Sub、NATS、Kafka 或数据库 outbox |
| demo 签名 Cookie | 企业 SSO / session service / 网关注入身份 |
| 单机 Node 适配器 | Node / Bun / Deno / Serverless 各自的 Web Request 适配层 |

`@plingjs/delegation` 不替企业决定数据库 schema、消息中间件、租户规则或业务授权。
生产 schema、outbox、Redis 限流 / 重放与两副本验收见
[`website/operations/deploy-to-production.md`](../../website/operations/deploy-to-production.md)。
