# 案例 023 · 复合动作（一次业务操作 = 1 个 tool）

**一句话**：业务只多了一处声明 `v-tool="[fillNote, deleteOrder]"` ——
两条**流程**（`fill_note` 8 步 / `delete_order` 6 步）。对模型它们是 **1 个 tool**（标签 `流程:8 步`），
内部按写死的顺序走完：一次确认、一份变更证据、失败时说清做到第几步。

```ts
steps: [
  { action: "set_status", args: { value: "all" }, desc: "把状态筛选清成「全部」" },
  { action: "search_query", args: { text: "{{orderId}}" }, desc: "输入订单号" },
  { action: "search_enter", args: { key: "Enter" } },
  { action: "edit@order:{{orderId}}", desc: "打开编辑弹窗" },
  { action: "dialog_note", args: { text: "{{note}}" }, desc: "填上备注" },
  { action: "dialog_save", desc: "保存并关闭弹窗" },
  { action: "search_query", args: () => ({ text: "" }), desc: "清空搜索框" },   // 占位符不接受空值 → 函数逃生口
  { action: "search_enter", args: { key: "Enter" } },
]
```

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-023-vue-order-flow dev     # 打开 /demo/
pnpm --filter @plingjs/case-023-vue-order-flow test    # 72 个用例（+ 1 个真模型用例默认跳过）
```

**接真模型**：把 `.env.example` 复制成 `.env.local`，填 `VITE_AGENT_BASE_URL` / `VITE_AGENT_MODEL` /
`VITE_AGENT_API_KEY`，重启 dev server。没配就是自带的脚本模型（不联网、不花钱）。
实测 `deepseek-chat`：一句「把 SO-1002 的备注改成『约吃饭』」→ **1 次 `fill_note`**、8 步、约 3 秒。

```bash
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-023-vue-order-flow test real-model   # 会花 token
```

浮窗里两条任务**各点一次**，对比「最近操作」的行数：

- **（对照）一步步做同一件事（5 轮）** → 5 行（模型自己拼）；
- **把 SO-1002 的备注改成「约吃饭」（一条流程）** → **1 行**（点开明细能看到 8 步逐步账本）。

勾上右上角控制台的 **「确认闸门」** 再点一次：那条流程**只问一次**（列出要走哪几步）；
再点 **「删掉 SO-1001（一条流程，危险）」**：danger 每次都问、不给「总是允许」。

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| 复合动作的编排与账本（`FlowStep` / `FlowReport` / `renderTemplate` / 深度上限） | `packages/core/src/flow.ts` |
| 执行流水线第 6 步分叉成 `runFlow`：逐步解析 + 逐步落定 + 失败中断 + 步进节奏 | `packages/core/src/executor.ts` |
| 权限聚合：外层一次确认（风险取最严那档）；比批准过的更严时**当场再问** | `packages/core/src/executor.ts` + `policy.ts` 的 `ConfirmRequest.flow` |
| `v-tool` 的 `steps` → `primitive: "flow"`、`flowSteps`、**不挂 `run`**、空流程告警 | `packages/vue/src/directive.ts` + `target.ts` |
| 模型侧：清单 / 工具描述里的 `流程: N 步`；`STEP_FAILED` 的可行动提示；「最近操作」里的逐步明细 | `packages/agent/src/{prompt,protocol,loop,activity}.ts` |
| 业务侧：两条流程的声明（唯一一处改动） | `src/components/OrderAdmin.vue` |
| 对照组：同一件事「1 次调用」vs「5 轮往返」 | `test/flow.test.ts` |
| 真模型直接选流程（清单标签 + 系统提示第 13 条） | `test/real-model.test.ts` + `packages/agent/src/prompt.ts` |

教程：`docs/TUTORIAL.md`。相关案例：`cases/022-vue-order-scroll`（时序与落定）。
