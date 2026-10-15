# 案例 010 · 订单后台 + 状态暴露

**一句话**：业务页面只多了一处声明（`useAgentState`，约 10 行），agent 就从「只能看到能点什么」
升级到「还知道页面此刻是什么样」——筛选条件、搜索词、排序、筛剩几条。

## 跑起来

```bash
pnpm install
pnpm --filter @pageelf/case-010-vue-order-admin-state dev     # 打开 /demo/
pnpm --filter @pageelf/case-010-vue-order-admin-state test    # 状态暴露 + agent 闭环 + 业务回归
```

右栏顶部实时显示**模型此刻看到的状态**（和模型系统消息里 `<page_data>` 的内容是同一份）。
试试这组对比：

1. 点「只看待审批的订单」→ 状态变成 `status: "pending", shown: 14`；
2. 点「当前列表是什么状态？」→ 回答直接引用这几个值；
3. 点「确保列表是未筛选状态」→ 看到列表被筛过，才动手清（**干净时 0 个动作**，不瞎折腾）。

## 这一版证明了什么

| 能力 | 对应文件 |
| --- | --- |
| 一行声明暴露状态，随组件卸载自动注销 | `src/components/OrderAdmin.vue`、`packages/vue/src/state.ts` |
| 模型每轮都看得到**最新**状态（筛过之后值就变了） | `test/state-exposure.test.ts` |
| 状态有界序列化：只给视图，不倾倒 42 行明细 | `packages/core/src/state.ts` |
| 状态驱动决策：干净就 0 动作，脏了才清 | `demo/App.vue` |

教程：`docs/TUTORIAL.md`；设计取舍：`docs/STATE-01.md`。
