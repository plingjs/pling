# 案例 017 · Todo + 记录（`v-record`）

**一句话**：业务只多了一行 `v-record`，agent 就从「只能照着动作清单点名（删 t4）」变成
**读得到每一条待办的内容 / 是否完成 / 优先级** —— 于是能回答「把优先级最高的一件事标记完成」
这种**基于数据**的问题。

上一版（同一个业务的接入成本收敛）见 `cases/014-vue-todo-dock`；记录能力的订单版见 `cases/016-vue-order-records`。

## 跑起来

```bash
pnpm install
cp .env.example .env.local                          # 想用真模型就填 VITE_AGENT_API_KEY，然后重启 dev server
pnpm --filter @plingjs/case-017-vue-todo-records dev     # 打开 /demo/
pnpm --filter @plingjs/case-017-vue-todo-records test    # 62 个用例（真模型那 2 个默认跳过）
```

打开页面看右上角控制台的「模型看到的行数据」：6 条待办、每条带 内容 / 已完成 / 优先级。
点右下角浮窗里的任务「把优先级最高的一件事标记完成」：agent 先**读记录**算出目标（t1），再勾掉它
—— 决策来自数据，动作只负责执行。（真模型拿到的是同一份数据：框架把它拼进系统消息的 `<page_data>`。）

浮窗里有两个页签，分工别搞混：**对话**只说人话（执行中是一个「正在执行…」的指示，不刷
`composer_text{"text":…}` 这种流水）；**最近操作**是框架自己记的账本，一步一条 ——
动作 id、开发者写的 `desc`、模型**原样填的参数**、结果（成功 / 失败 / 已拦截）都在那儿。
业务自己的审计日志仍然归业务（本案例是控制台的「业务侧审计日志」）。

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| 一行 `v-record` → 这一行成为可读记录（id 取 `data.id`，字段由声明决定） | `src/components/TodoItem.vue`（本案例唯一的业务改动） |
| 只暴露**有用**的字段：`createdAt` 这种时间戳不喂给模型（省 token，也没有歧义） | 同上：`fields: { 内容, 已完成, 优先级 }` |
| 字段是**实时读**的：勾选 / 改优先级 / 编辑文本后，模型看到的就是新值 | `packages/vue/src/record.ts` 的 `liveFields` |
| 顺序 = **页面上的顺序**（Vue 批量挂载会把登记顺序打乱，快照按 DOM 位置排） | `RecordDeclaration.order`（core）+ `packages/vue/src/directive.ts` |
| 有界序列化 + 条数上限 + **报数**（列表再长也不会把上下文顶爆，也不会让模型以为「就这些」） | `packages/core/src/registry.ts` 的 `RecordLimits` |
| 行数据与行内动作**对称**：`remove@t4` ↔ 记录 `t4`（提示里的例子也来自当前快照） | `packages/agent/src/prompt.ts` 的 `renderRecords` |
| 与搜索 / 筛选同一条链：列表被收窄时，记录跟着 DOM 一起收窄 | 同上 + `v-record` 随元素挂载 / 卸载 |

教程：本案例 `docs/TUTORIAL.md`（实现思路与取舍）；**框架怎么用**看主教程 [`docs/GUIDE.md`](../../docs/GUIDE.md)（以本案例为例）。
