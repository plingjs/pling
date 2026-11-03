# 案例 044 · 后端签发的一次性审批回执

043 证明了“用户点允许后，页面能换来并消费一次性 receipt”。044 继续收紧一个关键边界：
**challenge 不能由页面自己生成，绑定也不能在 grant 时被页面替换。**

```text
Codex / Claude
  │ stdio MCP
  ▼
本地桥 ── pending_approval（没有 token）──▶ 业务页面
                                             │ 展示前面板先申请 challenge
                                             ▼
                                     POST /approval/challenge
                                             │ 后端生成 challengeId / challengeToken
                                             │ 保存 request / capability / record /
                                             │ argsHash / user / agent / session / expiry
                                             ▼
                                    用户点“允许本次”
                                             │ grant
                                             ▼
                                      审批后端 127.0.0.1:5202
                                             │ 返回 opaque receipt token
                                             ▼
                                    页面向后端 consume
                                             │ 用户 + challenge 关联 + 未过期 + 未用过
                                             ▼
                                      executor 执行真实业务动作
```

Agent 永远拿不到 challengeToken 或 receipt token；它只能看到 `pending_approval`，之后用
`pling_surface_approval_status` 查询最终结果。页面确认面板只展示后端签发的 challengeId。

```bash
pnpm --filter @plingjs/case-044-vue-order-approval-issued dev   # 审批后端 5202 + 业务页 5200
pnpm --filter @plingjs/case-044-vue-order-approval-issued smoke # MCP → 桥 → challenge → grant/consume
pnpm --filter @plingjs/case-044-vue-order-approval-issued test
```

接入 Codex 的示例（路径按本机项目位置调整）：

```bash
codex mcp add pling-demo-044 -- \
  node cases/044-vue-order-approval-issued/mcp-server.mjs
```

打开 `http://localhost:5200/demo/`，重启 Codex 会话后说：

```text
用 pling-demo-044 MCP 描述当前订单页面，找出金额最高的待审批订单并审批它。
```

审批面板出现在业务页。点“拒绝”不会请求后端；点“允许本次”后，页面先向后端换取并消费回执，
成功才执行。外部只开放搜索、筛选、排序与审批；删除、编辑、打电话连能力清单都不会出现。

教程：`docs/TUTORIAL.md`。设计边界、错误码、验证方法和生产差距都在那里。
