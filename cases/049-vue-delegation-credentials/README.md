# 049 · 委托凭证生命周期

这个案例演示外部 Agent 接入企业页面时，凭证应该怎样签发、验证、轮换和撤销。它不是新的协议 API，而是 `SurfaceSession` 之前缺少的那一层参考实现：

```text
用户登录态
  → 后端签发短期 opaque credential
  → 外部 Agent 保存 token
  → 页面 / 传输层 introspect
  → 只把安全视图映射成 SurfaceSession
  → createSurface() 按 expose ∩ scope 执行
```

页面左侧仍是 048 的纯 Vue 工单业务；右侧是只供真人操作的凭证控制台。凭证控制台**没有** `v-tool`，所以页面内 Agent 和外部 Agent 都不能自己签发、轮换或撤销凭证。

## 跑起来

```bash
pnpm --filter @plingjs/case-049-vue-delegation-credentials dev
```

- 业务页：`http://localhost:5206/demo/`
- 凭证后端：`http://127.0.0.1:5207`

## 手动验证

| 操作 | 预期 |
| --- | --- |
| 「签发委托」→「读取能力清单」 | Scope 为“读取 + 关闭工单”时，Surface 返回 5 个能力 |
| 「关闭所选工单」选 T-1001 | 左侧 T-1001 变为已关闭，最近协议事件出现 `invoke / completed` |
| 「轮换 token」→「验证轮换前的旧 token」 | 旧 token 返回 `DELEGATION_REVOKED`；delegation / session id 不变 |
| 「撤销」→「关闭所选工单」 | Surface 返回 `SESSION_REVOKED`，业务不再执行 |
| 重新签一份“只读搜索 / 筛选”委托 → 关闭工单 | 返回 `CAPABILITY_NOT_EXPOSED` |
| 签发 10 秒凭证，等待过期后读取能力清单 | 返回 `SESSION_EXPIRED` |

## 文件地图

- `lib/delegation-store.mjs`：内存参考存储；token 只以 SHA-256 哈希保存。
- `lib/delegation-server.mjs`：用户会话 Cookie + issue / introspect / refresh / revoke HTTP API。
- `demo/delegation/client.ts`：浏览器侧客户端与 `SurfaceSession` 映射。
- `src/components/DelegationConsole.vue`：真人操作的控制台与 Surface 调用模拟。
- `test/`：存储、HTTP、客户端、Surface 联调与原有工单业务测试。

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。生产环境不要照抄内存 Map 和 demo 用户会话。
