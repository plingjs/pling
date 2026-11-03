# 案例 021 · Todo + 期望（`expect` / `waitFor`）

**一句话**：**点下去了 ≠ 事情发生了。**本案例让框架**等到事情真的发生**再下结论。

业务侧只做了一件事：写操作都走一次**假后端**（`src/api/backend.ts`，默认 400ms）。
框架侧对应三件：

- `v-tool` 里多一个 `expect`：声明「这一步成功的判据」，执行流水线等它成立才报成功；
- **注入的 `run` 会被 `await`**；
- 成功回执里多一句 `expect`：「框架确认过这件事发生了」。

前置：`cases/020-vue-todo-derived`（同一份业务 + 自动派生）。

## 跑起来

```bash
pnpm install
cp .env.example .env.local                          # 想用真模型就填 VITE_AGENT_API_KEY，然后重启 dev server
pnpm --filter @plingjs/case-021-vue-todo-waitfor dev     # 打开 /demo/
pnpm --filter @plingjs/case-021-vue-todo-waitfor test    # 104 个用例（真模型那 2 个默认跳过）
```

打开页面，对浮窗说「**添加一条：买牛奶**」，然后看浮窗「最近操作」里这一步的回执：

```
composer_submit ｜ 变更：新增 1 行（t7） ｜ expect：新待办出现在列表里
```

再把右上角演示控制台的「**后端延迟**」拨到 0 试一次 —— 动作照样成功，但那句
「执行前后快照没有观察到变化」会回来。**这不是动作错了，是快照取早了**，这正是声明式期望要解决的问题。

## 本案例验证了什么

| 结论 | 对应文件 |
| --- | --- |
| 有 `expect`：等到「真的进列表」才回话，变更证据是 `changed.records.added = ["t7"]`（面板上显示成「新增 1 行（t7）」） | `test/expect.test.ts`（走完整执行流水线，不是直接调 `run`） |
| 没有 `expect`：同样一个动作，回执变成「没有观察到变化」 | 同上（对照组） |
| 不成立时是 `EXPECTATION_FAILED`：「**已经执行**，但没等到期望的结果」 | `packages/core/src/executor.ts` 第 6.5 步 |
| 声明 `expect` 不需要改框架调用方式：写回一行 `v-tool` 就行，**id 可以一模一样** | `src/components/TodoItem.vue`（`remove@行id`：和 020 派生出来的完全同名） |
| 判据读**业务状态**（`lastAdded`），不猜 DOM | `src/components/TodoComposer.vue` + `src/composables/todos.ts` |

教程：本案例 `docs/TUTORIAL.md`；**框架怎么用**看 [`docs/GUIDE.md`](../../docs/GUIDE.md) §3.8；
设计取舍见 [`docs/PERCEPTION-01.md`](../../docs/PERCEPTION-01.md) §19。

## 能力边界

- **滚动时序需单独处理**：滚动动画的 300–500ms 不会仅凭 `expect` 自动消失；必要时使用 `settle` 或动作级 `timeout`。
- **没有全局默认超时**：超时目前按动作声明，未提供 `createPling({ expect: { timeout } })` 这类全局配置。
- **失败不自动重试**：`EXPECTATION_FAILED` 只是如实告知，要不要重来交给模型 / 人。
- 派生动作不推断 `expect`；需要等待业务结果时，应显式声明动作与成功判据。
