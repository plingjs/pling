# Vue Router 零配置页面身份

一个使用 Vue Router 的订单应用：`/orders` 是列表，`/orders/:id` 是详情。
它与页面身份案例使用同一套业务，但入口不再显式传入 router，只保留标准的
`app.use(router)`；Pling 在挂载时自动读取 `$router`。

本案例验证：标准 Vue Router 项目不需要为了页面身份重写入口接线，Agent 仍能知道当前位于列表页还是详情页。

## 跑起来

```bash
pnpm --filter @plingjs/case-030-vue-router-zero-config dev -- --port 5190 --strictPort
```

打开 `/demo/`，在助手里输入：

- 「打开 SO-1002，标记已发货，再返回列表」
- 「打开 SO-1003 的详情」

没有 `.env.local` 时使用脚本模型；配置 `VITE_AGENT_*` 后改走真实模型。真模型测试需要
`PLING_REAL_MODEL=1`，默认跳过。

## 观察点

- 列表页身份为 `/orders`；进入详情后自动变为 `/orders/SO-1002`，并带上 `params.id`；
- `app.use(router)` 与 `app.use(pling.plugin)` 的安装顺序不影响自动探测；
- 显式 `page.router` 仍然优先；
- URL query 默认不进入快照，只有 `page.queryKeys` 白名单中的字段会暴露；
- `page: false` 可完全关闭页面身份。

完整说明见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
