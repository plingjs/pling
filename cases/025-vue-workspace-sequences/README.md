# 单元素操作的序列化与流程续跑

**一句话**：复杂控件不是「再补五个原语」，而是**一个动作 + 一串步骤**。
业务侧只做两件事：给元素写 `v-tool`（普通动作或 `steps` 流程）、给 `v-for` 的一行写 `v-record`；
hover 是唯一新增的浏览器原语，其余四类都靠既有能力表达。

| 场景 | agent 的路径 | 为什么不是新原语 |
| --- | --- | --- |
| hover | `open_more_menu`（`action: "hover"`） | 浏览器没有「只让菜单出现」的通用方法；指针进入是真实原语 |
| 拖拽 | `move_ticket` = `select_ticket` → `drop_into_column` | 拖拽是「选中 + 放入」的序列；人工拖拽与 agent 调用同一个 `moveTicket` |
| 上传 | `upload_attachment` = 打开 → `attach_file` → 确认 | 浏览器安全模型不允许脚本改 `file input`；文件来自业务注入 |
| 日期选择器 | `set_due_date` = 打开 → 年 → 月 → 日 → 确认 | 五步都是页面已有的动作；日期不是「一个字符串」 |
| 图表点选 | `inspect_month` = `select_chart_point` → 打开明细 | 一条带动态选项的动作，而不是「7 月 / 8 月 / …」六个动作 |

```ts
// 拖拽：对模型是 1 个 tool，内部两步；人工拖拽调同一个函数
const moveTicketFlow = {
  id: "move_ticket",
  kind: "write",
  desc: "把一张工单移到指定列（选中 → 放入；和人工拖拽调用同一个移动函数）",
  params: [
    { name: "ticket", label: "工单", options: () => visibleTickets.value.map(/* … */) },
    { name: "column", label: "目标列", values: ["todo", "doing", "done"] },
  ],
  steps: [
    { action: "select_ticket", args: { ticket: "{{ticket}}" }, desc: "选中这张工单" },
    { action: "drop_into_column", args: { column: "{{column}}" }, desc: "放进目标列" },
  ],
};
```

```diff
-<article v-for="ticket in ticketsIn(column.id)" :key="ticket.id" draggable="true">
+<article v-for="ticket in ticketsIn(column.id)" :key="ticket.id" v-record="ticket" draggable="true">
```

归档后卡片会从看板卸载，所以详情区也登记同一条记录（`v-record="selected"`）；
快照取第一份，卡片卸载后详情区自动接棒。

## 跑起来

```bash
pnpm install
pnpm --filter @plingjs/case-025-vue-workspace-sequences dev     # 打开 /demo/
pnpm --filter @plingjs/case-025-vue-workspace-sequences test    # 16 个用例（+ 1 个真模型默认跳过）
```

接真模型：把 `.env.example` 复制成 `.env.local`，填 `VITE_AGENT_BASE_URL` / `VITE_AGENT_MODEL` /
`VITE_AGENT_API_KEY`，重启 dev server。没配就是自带脚本模型（不联网、不花钱）。

```bash
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-025-vue-workspace-sequences test real-model   # 会花 token
```

## 在浮窗里看什么

| 点这条任务 | 看什么 |
| --- | --- |
| 把「导出报表字段缺失」移到处理中 | 1 次 `move_ticket`、2/2 步；卡片真的换列；`changed` 说 `T-1002` 的 `column` 变了 |
| 归档当前工单 | 1 次 `archive_current`、2/2 步；菜单项在 hover 之前**不在动作清单里** |
| 把回款日设为 2026-11-30 | 1 次 `set_due_date`、5/5 步；日期选择器打开后逐步点选并确认 |
| 上传附件 invoice.pdf | 1 次 `upload_attachment`、3/3 步；附件由业务注入，不伪造 file input |
| 查看 10 月的金额明细 | 1 次 `inspect_month`、2/2 步；一条带动态选项的图表动作 |
| 回款日 2026-11-30（第一次选日失败，自动续跑） | 第 4 步失败后拿到 `resume`，agent 调 `pling_resume_flow` 从第 4 步继续；前 3 步不重放 |

每条任务在「最近操作」里只有 **1 行**，点开是 N 步明细。

## 续跑演示

日期选择器天然适合演示「做到一半失败」：

1. 勾选页面里的「下一次选『日』故意失败（演示续跑）」；
2. 在浮窗里点「回款日 2026-11-30（第一次选日失败，自动续跑）」；
3. 前 3 步（打开 → 年 → 月）成功，第 4 步「选日」抛错；
4. 失败回执带 `error.resume`，agent 看到后调用 `pling_resume_flow { runId }`；
5. 框架只重试第 4 步，再走第 5 步「确认」。

右侧控制台的「续跑句柄」一栏只在这段时间显示 `pling_resume_flow` ——
没有失败流程时它**不在动作清单里**。`due_day` 步骤声明了 `idempotent: true`，
因为重复选同一个日期不会多出业务数据；这也是执行后失败默认不允许自动重试的例外条件。

## 本案例验证了什么

| 能力 | 对应文件 |
| --- | --- |
| `hover` 原语：`pointerover` / `pointerenter` / `mouseover` / `mouseenter` | `packages/core/src/{types,primitives}.ts`、`packages/vue/src/{dom,target,directive}.ts` |
| `action: "hover"` 声明 + read 下限 | `packages/vue/src/directive.ts` |
| 拖拽 / 归档 / 日期 / 上传 / 图表全部写成 `steps` | `cases/025-vue-workspace-sequences/src/components/Workspace.vue` |
| 文件上传走业务注入，不模拟 `input[type=file]` | 同上（`attach_file`） |
| 图表用一条带动态选项的动作收敛，避免 N 个点动作 | 同上（`select_chart_point`） |
| 行数据 `v-record`：流程成功后 `changed` 看得见列变化 | 同上 + `test/sequences.test.ts` |
| 真模型直接选流程：1 次调用、2/2 步 | `test/real-model.test.ts` |
| 失败后续跑：`STEP_FAILED.error.resume` + 动态 `pling_resume_flow` | `packages/core/src/executor.ts`、`test/sequences.test.ts` |

教程：`docs/TUTORIAL.md`。相关案例：`cases/024-vue-order-params`（参数语义）。
