# 案例 016 · 订单后台 + 记录（`v-record`）

**一句话**：业务只多了一行 `v-record="order"`，agent 就从「只能照着动作清单点名」变成
**读得到每一行的字段** —— 于是能回答「找出金额最高的那一笔」这种**基于数据**的问题。

## 跑起来

```bash
pnpm install
pnpm --filter @pageelf/case-016-vue-order-records dev     # 打开 /demo/
pnpm --filter @pageelf/case-016-vue-order-records test    # 51 个用例
```

右上角控制台里多了一行读数：**模型看到的行数据**（此处 N 条 / 共 42 条）。
点浮窗里的任务「审批金额最高的那一笔订单」：脚本模型（`demo/scripted-llm.ts`）会先**读记录**
算出金额最高的是谁（`SO-1042`），把它搜出来，再审批 —— 决策来自数据，动作只负责执行。
（真模型拿到的是同一份数据：框架把它拼进系统消息的 `<page_data>`。）

## 这一版证明了什么

| 能力 | 对应文件 |
| --- | --- |
| 一行 `v-record="row"` → 这一行成为可读记录（id 取 `row.id`，其余字段整行读进） | `src/components/OrderAdmin.vue`（只有这一处改动） |
| 字段是**实时读**的：勾选 / 审批 / 改备注后，模型看到的就是新值 | `packages/vue/src/record.ts` 的 `liveFields` |
| 有界序列化 + 条数上限 + **报数**（42 行不会把上下文顶爆，也不会让模型以为「就这些」） | `packages/core/src/registry.ts` 的 `RecordLimits` |
| 行数据与行内动作**对称**：`remove@order:SO-1001` ↔ 记录 `SO-1001` | `packages/agent/src/prompt.ts` 的 `renderRecords` |
| 与作用域同一条裁剪链：列表滚出视口 → 行数据也不进上下文 | 同上 + `v-scope` |

教程：`docs/TUTORIAL.md`；路线图（S2）与回填：`docs/PERCEPTION-01.md`。
上一版（层叠）见 `cases/015-vue-order-admin-overlay`。
