# 案例 022 · 时序与落定（滚动 / 动画）

**一句话**：业务只多了一处声明 `v-tool="scrollOrders"`（「滚到第 N 条」），
它的 `run` 里**没有一行「等」**——平滑滚动是异步的，等的是框架升级后的 `settle`：
**等页面停下来再取快照**。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-022-vue-order-scroll dev     # 打开 /demo/
pnpm --filter @plingjs/case-022-vue-order-scroll test    # 59 个用例
```

点浮窗里那条任务 **「滚到下面，审批最后一条」**（一句话 = 两步：滚动 + 审批），
然后看右上角控制台的两行读数：**页面此刻在动吗**、**快照里的行内动作覆盖到第几条**。
「最近操作」里 `scroll_orders` 那一步的回执会告诉你滚进来 / 滚出去了哪些动作。

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| 「页面还在动」的**共同计数**（幂等登记 / 超时不抛异常） | `packages/core/src/pending.ts` |
| 滚动观察器：capture 收**元素**上的滚动、续期、安静 120ms 后注销、`prefers-reduced-motion` | `packages/vue/src/scroll.ts` |
| 框架自己发起滚动时**先登记再动手**（绕开「第一帧还没开始滚」） | `packages/vue/src/dom.ts` / `directive.ts` |
| `settle` = 宏任务 → 等「停」 → 一帧 | `packages/agent/src/loop.ts` 的 `defaultSettle` |
| 业务侧的**语义化滚动动作**（「一条动作管全部」，比 `pling_scroll_*` 滚一屏便宜） | `src/components/OrderAdmin.vue`（唯一一处改动） |
| 对照组：同一动作「不等落定」→ `changed` 说「无变化」（时序误判）；「等落定」→ 如实说出滚进 / 滚出 | `test/scroll-settle.test.ts` |

教程：`docs/TUTORIAL.md`。相关案例：`cases/021-vue-todo-waitfor`（声明式期望）。
