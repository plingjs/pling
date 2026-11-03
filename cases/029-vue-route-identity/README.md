# 页面身份与路由感知

一个 Vue Router 的订单应用：`/orders` 是列表，`/orders/:id` 是详情。
业务只做两件事：进入某条订单的详情、在详情里改状态、再返回列表。

本案例验证：**跨页操作时，agent 能不能确认自己真的到了目标页面，而不是接着对上一页的动作清单发号施令。**

## 跑起来

```bash
pnpm --filter @plingjs/case-029-vue-route-identity dev -- --port 5189 --strictPort
```

打开 `/demo/`，点右下角助手：

- 「打开 SO-1002，标记已发货，再返回列表」
- 「打开 SO-1003 的详情」

没配 `.env.local` 时使用演示脚本模型；配置 `VITE_AGENT_*` 后自动改走真模型。
真模型 opt-in 用例默认跳过，设置 `PLING_REAL_MODEL=1` 才会执行。

## 业务侧新增了什么

1. 一个 Vue Router（列表 / 详情两条路由，各有 `meta.title`）；
2. demo 入口把 router 交给 Pling：`createPling({ page: { router } })`；
3. 页面原来的 `v-tool` / `v-record` / `v-scope` 声明保持不变。

组件里的业务函数没有为 agent 增加任何状态机或路由分支。接入页面身份只改了**入口接线**，
不是把每个页面都改造一遍。

## 你能观察到的

- 列表页快照：`page = { path: "/orders", title: "订单列表", name: "orders" }`；
- 进入详情后：`path = "/orders/SO-1002"`、`name = "order-detail"`、`params.id = "SO-1002"`；
- 返回列表后，页面身份跟着回到 `/orders`；
- 路由变化即使没有带来动作 / 状态变化，也会进入 `changed`；
- URL 里的 `?token=...` 默认**不会**进入快照；只有 `page.queryKeys` 白名单里的 key 才会暴露；
- `AgentPanel` 里能看到模型读到的当前页面。

完整教程见 [`docs/TUTORIAL.md`](./docs/TUTORIAL.md)。
