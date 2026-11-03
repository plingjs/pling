# 案例 042 · 进程外 Agent / MCP

业务页面先保持打开，Codex / Claude 通过本地 stdio MCP server 发现并调用页面声明的
`pling.surface/0.1` 能力。Agent 不读 DOM、不猜选择器，也没有“代用户批准”的工具。

```text
Vue 订单页面 ──loopback WebSocket── 本地桥 ──stdio MCP── Codex / Claude
      │                                  │
   v-tool / v-record                 describe / invoke
   executor / 确认                   approval_status（只查结果）
```

```bash
pnpm --filter @plingjs/case-042-vue-order-mcp dev       # 业务页：http://localhost:5280/demo/
pnpm --filter @plingjs/case-042-vue-order-mcp smoke     # 不装 Agent 也能验证协议闭环
pnpm --filter @plingjs/case-042-vue-order-mcp test
```

接入 Codex 的示例（路径按本机项目位置调整）：

```bash
codex mcp add pling-demo -- \
  node cases/042-vue-order-mcp/mcp-server.mjs
```

重启 Codex 会话、打开业务页后，在 Codex 里说：

```text
用 pling-demo MCP 描述当前订单页面，找出金额最高的待审批订单并审批它。
```

审批会停在业务页面的确认面板；Agent 只能拿到 `pending_approval` 与 `reviewUrl`，
用户点“允许本次”后，Agent 再用 `pling_surface_approval_status` 查询真实结果。

外部只开放搜索、筛选、排序和审批；删除、编辑、打电话不在 allowlist 中，连能力清单都不会出现。
接入细节、MCP 工具定义、验证步骤和限制见 `docs/TUTORIAL.md`。
