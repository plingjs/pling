# 051 · 委托凭证多实例方案

这个案例回答一个上线前的问题：**当页面和凭证服务不止一个实例时，A 撤销凭证，B 怎样立刻知道？**

它不是新的核心框架 API，而是一份可替换的生产方案参考：

```text
页面 5210
  ├─ /delegation-a → 实例 A 5211
  └─ /delegation-b → 实例 B 5212
          │                 │
          └──── .data ──────┘
              credentials.json  凭证哈希 / 撤销记录
              events.jsonl      跨进程失效日志

共享签名 Cookie：A 建立的用户会话，B 也认得
SSE：A 撤销 → 日志 → B poll → B 页面立即失效
兜底：每次 describe / invoke 前仍 introspect
```

## 这个案例验证什么

- 凭证签发、轮换、撤销不再依赖单个 Node 进程内存；
- 两个独立 HTTP 进程共享同一份持久化凭证状态；
- 共享密钥签名的用户 Cookie 可以跨实例识别同一个用户；
- A 撤销后，B 的 SSE 收到安全事件，当前页面立即 fail-closed；
- 即使 B 的 SSE 断了，下一次调用前的 `introspect` 仍会从共享存储发现撤销；
- 共享文件只保存 token 哈希，不保存 bearer token。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-051-vue-delegation-multi-instance dev
```

- 业务页：`http://localhost:5210/demo/`
- 凭证实例 A：`http://127.0.0.1:5211`
- 凭证实例 B：`http://127.0.0.1:5212`

数据目录是 `cases/051-vue-delegation-multi-instance/.data`，已加入 `.gitignore`。不要提交里面的内容。

## 手动验证

| 操作 | 预期 |
| --- | --- |
| 打开页面 | `共享会话` 显示 `A = B · 同一用户`，两条 SSE 都显示已连接 |
| 保持 API 实例 A，签发委托 | 实例 A 签发并 introspect 成功 |
| 把 API 实例切到 B，关闭 T-1001 | B 能读取同一份凭证；T-1001 关闭，证明共享存储生效 |
| 保持实例 B，点「在实例 A 撤销」 | A 撤销；A/B 至少一条 SSE 事件到达，状态立即变为已撤销 |
| 再点「关闭所选工单」 | 返回 `SESSION_REVOKED`，业务不执行 |
| 暂停事件流，再让另一实例撤销 | 下一次调用仍由所选实例的 introspect 兜底拒绝 |

持久化与重启后的行为由 `test/shared-store.test.mjs` 与 `test/multi-instance.test.mjs` 覆盖。完整的双进程 SSE 验证也在这两个测试里，不依赖浏览器。

## 文件地图

- `lib/delegation-store.mjs`：内存存储 + 文件共享存储；文件实现用锁文件和原子 rename。
- `lib/delegation-events.mjs`：内存事件总线 + 追加日志跨进程事件总线。
- `lib/session-cookie.mjs`：共享 secret 签名的无状态 Cookie。
- `lib/delegation-server.mjs`：凭证 HTTP / SSE 参考后端。
- `demo/delegation/client.ts`：浏览器客户端，支持 A/B 两个 baseUrl。
- `src/components/DelegationConsole.vue`：双实例控制台、共享会话提示与跨实例撤销。
- `test/multi-instance.test.mjs`：A/B 双进程、跨实例 SSE、共享 Cookie 与 fail-closed。

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。

## 生产替换点

本案例用本地文件与轮询让两个进程可验证；生产不能照抄这层实现：

| 参考实现 | 生产替换 |
| --- | --- |
| `.data/credentials.json` + 锁文件 | Postgres / MySQL / Redis 事务存储 |
| `.data/events.jsonl` + poll | Redis Pub/Sub、NATS、Kafka 或数据库 outbox |
| demo 签名 Cookie | 企业 SSO / session service / 真实登录态 |
| 单机文件目录 | 共享数据库与消息基础设施 |

框架应负责 `SurfaceSession`、事件字段、错误码和适配器契约；具体存储、登录和部署仍然属于企业后端。
