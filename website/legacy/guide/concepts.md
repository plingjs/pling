# 关键概念

这一页把 Pling 的词汇表讲清楚。看懂这四个词，后面所有 API 都只是填参数。

## 声明（declaration）

你在业务代码里写的东西，一共四种：

| 声明 | 回答的问题 | 指令 / API |
| --- | --- | --- |
| 动作 | **这个元素能干什么** | `v-tool` |
| 记录 | **这一行是什么数据** | `v-record` |
| 区域 | **这块地方是什么** | `v-scope` |
| 状态 | **页面此刻是什么样** | `useAgentState` / `useAgentStoreState` |

没声明的元素，模型既看不到也点不到 —— 除非你打开了[自动派生](/guide/derivation)：
那是框架**自己推**出来的声明（标着 `source: "derived"`，模型清单里带 `derived` 标签），
和手写声明走同一条流水线，只是没人替它的语义背书。

## 快照（snapshot）

框架把声明翻译成的、「此刻」的页面世界观：

```ts
pling.registry.snapshot();
// → { actions: [...], recordIds: [...], offscreenRecordActions: [...],
//     records: [...], unavailable: [...], scopes: [...], state: {...} }
```

快照是**实时组装**的，每次模型请求都重新算一遍，所以：

- 勾选 / 筛选 / 弹窗开关，模型看到的立刻跟着变；
- 滚出视口的普通元素**自动不进** `actions`；行内动作若指向活跃记录，会进入
  `offscreenRecordActions` 并保留 `record` 身份，执行前自动滚动（[视口外记录](/guide/offscreen)）；
- 行数据、动作数量都有**上限**，超了只报数（`（还有 N 条没有列出…）`），不会把上下文撑爆。

## 会话（session）

一次 `send()` 里的循环：

```text
用户说一句话
  └─▶ 组装快照 → 拼进模型请求 → 模型决定调哪个工具
        └─▶ 执行流水线（7 步）→ 把结果回读给模型
              └─▶ 世界刷新 → 再问模型一轮 …直到它给出最终回答
```

`<AgentDock />` 把这一整套接好了。想自己接，用 `createAgentRuntime()`。

## 动作 id 的规约

给动作起 id 是**有格式的**，框架靠它做折叠、权限与审计：

```text
动词@对象:id          例：remove@t4、edit@order:SO-1002
动词@作用域:行id      例：remove@orders:SO-1002
动词（全局动作）       例：toggle_all、composer_submit
```

- **动词**部分就是这一类动作的「形状」（`remove`），权限的「始终允许」按**形状**记，不按 id 记 ——
  否则 42 行列表要点 42 次「始终允许」；
- **`@` 后面**是它作用于谁。同形状的行内动作会自动**折叠成一条带 `record` 参数的模板**，
  `record` 填的就是行数据里的 id。
- **可选前缀 `namespace/`**：混合框架页面里，适配器可以给动作、记录、区域、状态 key、反馈 id 与指引目标统一加前缀，例如 `vue/draft`、`vue/item-1`、`vue/summary`、`vue/required`、`vue/focus`。
  它只加在完整 id 的最前面，不改变动词与 `@record` 的解析；带 `/` 的 id 视为已经写好完整前缀。
  详见[混合框架页面](/guide/mixed-framework#用-namespace-复用局部名字)。

## UI 原语（primitive）

框架只允许 agent 使用这一组固定动词。原语决定**怎么执行**和**参数形状**，你的声明提供**语义**和**风险**。

| 原语 | 含义 | 参数 | `kind` 下限 |
| --- | --- | --- | --- |
| `click` | 点击元素 | `{}` | `write` |
| `type` | 填写文本（聚焦 + 设值 + 触发 `input` / `change`） | `{ text }` | `write` |
| `select` | 选择选项（下拉 / 复选 / 单选） | `{ value }` | `write` |
| `press` | 按键（如回车提交） | `{ key }` | `write` |
| `scroll` | 滚动（到元素 / 到底 / 到顶） | `{ to }` | `read` |
| `navigate` | 路由跳转 / 打开链接 | `{}` | `read` |

原语通常由元素类型和 `v-tool` 的写法**自动推断**，你一般不用手写。

::: warning 原语有风险下限
声明不能比原语更松：`click` 不可能声明成 `read`。省略 `kind` 时默认按 `write`（fail-closed）。
:::

## 下一步

- 让元素能被操作：`v-tool` —— 见[指南写作计划](/guide/#写作计划)（写作中）
- 参考手册里的「动作 id 规约」（写作中）
