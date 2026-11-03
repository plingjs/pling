# 案例 043 · 可验证的一次性审批回执

042 证明了第三方 Agent 可以通过 MCP 调用页面能力；043 继续解决一个更关键的问题：
**用户在页面点“允许本次”之后，后端能不能验证这次批准确实发生过、只发生过一次、并且只对当前操作有效？**

043 把页面本地布尔值升级成一次性 approval receipt：

```text
Codex / Claude
  │ stdio MCP
  ▼
本地桥 ── pending_approval（没有 token）──▶ 业务页面
                                             │ 用户点“允许本次”
                                             ▼
                                    用户会话 + Cookie
                                             │ grant
                                             ▼
                                      审批后端 127.0.0.1:5284
                                             │ 返回 opaque receipt token
                                             ▼
                                    页面向后端 consume
                                             │ 绑定一致 + 未过期 + 未用过
                                             ▼
                                      executor 执行真实业务动作
```

Agent 永远拿不到 receipt token；它只能看到 `pending_approval`，之后用
`pling_surface_approval_status` 查询最终结果。

```bash
pnpm --filter @plingjs/case-043-vue-order-approval dev   # 审批后端 5284 + 业务页 5282
pnpm --filter @plingjs/case-043-vue-order-approval smoke # MCP → 桥 → 页面 → grant/consume
pnpm --filter @plingjs/case-043-vue-order-approval test
```

接入 Codex 的示例（路径按本机项目位置调整）：

```bash
codex mcp add pling-demo-043 -- \
  node cases/043-vue-order-approval/mcp-server.mjs
```

打开 `http://localhost:5282/demo/`，重启 Codex 会话后说：

```text
用 pling-demo-043 MCP 描述当前订单页面，找出金额最高的待审批订单并审批它。
```

审批面板出现在业务页。点“拒绝”不会请求后端；点“允许本次”后，页面先换取并消费回执，
成功才执行。外部只开放搜索、筛选、排序与审批；删除、编辑、打电话连能力清单都不会出现。

教程：`docs/TUTORIAL.md`。设计边界、错误码、验证方法和生产差距都在那里。
