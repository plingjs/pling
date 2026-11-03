# 案例 041 · 外部 Agent 能力面

同一份订单页面能力，既服务页内 Agent，也通过 `pling.surface/0.1` 服务另一个标签页里的外部 Agent。
外部 Agent 不读 DOM、不碰 store，只能调用企业显式开放的能力。

```bash
pnpm --filter @plingjs/case-041-vue-order-surface dev
pnpm --filter @plingjs/case-041-vue-order-surface test
```

打开两个标签页：

- 业务页面：`http://localhost:5194/demo/`
- 外部 Agent：`http://localhost:5194/demo/agent.html`（业务页顶部也有入口）

外部 Agent 能搜索、筛选、排序、请求审批；删除、编辑、打电话不在 allowlist 中，因此连能力清单都不会出现。
审批会在业务页面弹出页面侧确认，外部 Agent 不能替用户同意。

接入细节、协议、验证方法与限制见 `docs/TUTORIAL.md`。
