# 单元素操作序列（hover / 拖拽 / 上传 / 日期）

> 一句话：**拖拽、上传、日期选择器、图表点选不是五种新原语，而是五种动作序列。**
> 这一版只新增 `hover` 一个浏览器原语，其余全部用 `steps` 与业务注入表达。

## 它解决什么问题

复杂控件的直觉做法是「给每类控件造一个原语」。但真正难的不是最后那一下：

| 控件 | 人实际做了什么 |
| --- | --- |
| 悬浮菜单 | 指针移入 → 菜单出现 → 点菜单项 |
| 拖拽 | 按住卡片 → 移到另一列 → 松开 |
| 上传 | 打开面板 → 选文件 → 确认 |
| 日期选择器 | 打开 → 选年 → 选月 → 选日 → 确认 |
| 图表点选 | 点某根柱子 → 再点「查看明细」 |

它们都是**页面已有的动作按顺序组合**。各造一个原语会带来原语表膨胀、权限与审计重复实现、
以及绕过业务真实实现（人工拖拽调 `moveTicket`，原语却调另一套）三个问题。

## hover：唯一新增的原语

```vue
<button
  v-tool="{ id: 'open_more_menu', desc: '把指针移到「更多」上，展开菜单',
            action: 'hover', kind: 'read' }"
  @mouseenter="menuOpen = true"
>更多</button>
```

执行时依次派发：

```text
pointerover（冒泡）→ pointerenter（不冒泡）→ mouseover（冒泡）→ mouseenter（不冒泡）
```

| 事项 | 行为 |
| --- | --- |
| 风险下限 | `read`；省略 `kind` 仍按 fail-closed 视为 `write` |
| 参数 | `{}` |
| 目标 | 默认是声明元素本身，不自动改投内层元素 |
| 离开事件 | **不派发**；菜单保持打开，下一步才能点 |
| 纯 CSS `:hover` | **不会展开**（合成事件不改指针状态）；给 `run` 或改成 click |

逐步解析的意义在这里最直观：菜单里的 `archive_ticket` 在 hover 之前**不在注册表里**，
流程第 2 步跑到时才解析得到它。

## 拖拽：选中 → 放入

```ts
const selectTicketAction = {
  id: "select_ticket",
  desc: "选中一张工单卡片",
  params: [{ name: "ticket", label: "工单", options: () => visibleTickets.value.map(/* … */) }],
  run: (args) => selectTicket(String(args.ticket)),
};

const dropColumnAction = {
  id: "drop_into_column",
  desc: "把当前选中的工单放进指定列",
  params: [{ name: "column", label: "目标列", values: ["todo", "doing", "done"] }],
  run: (args) => moveTicket(selected.value.id, args.column as TicketColumn),
};

const moveTicketFlow = {
  id: "move_ticket",
  kind: "write",
  desc: "把一张工单移到指定列（选中 → 放入；和人工拖拽调用同一个移动函数）",
  params: [
    { name: "ticket", label: "工单", options: () => /* … */ },
    { name: "column", label: "目标列", values: ["todo", "doing", "done"] },
  ],
  steps: [
    { action: "select_ticket", args: { ticket: "{{ticket}}" }, desc: "选中这张工单" },
    { action: "drop_into_column", args: { column: "{{column}}" }, desc: "放进目标列" },
  ],
};
```

人工拖拽的 `dropOn` 与 `drop_into_column` 调**同一个** `moveTicket`。
不模拟 pointer 手势：拖拽会话依赖 `DataTransfer`、指针捕获与命中测试，合成序列既不可靠也不可移植。

## 上传：不伪造 file input

浏览器安全模型禁止脚本给 `<input type=file>` 赋值或读取本地文件。
所以上传不是原语，而是**业务注入**：

```ts
const attachFile = {
  id: "attach_file",
  kind: "write",
  desc: "把一份附件挂到当前工单（业务注入：不模拟 file input）",
  params: [
    { name: "name", label: "文件名，例如 invoice.pdf", minLength: 1, maxLength: 60 },
  ],
  run: (args) => addAttachment(String(args.name)),
};

const uploadFlow = {
  id: "upload_attachment",
  kind: "write",
  desc: "给当前工单上传一份附件（打开面板 → 挂上文件 → 确认）",
  params: [{ name: "name", label: "文件名，例如 invoice.pdf" }],
  steps: [
    { action: "open_upload_panel", desc: "打开上传面板" },
    { action: "attach_file", args: { name: "{{name}}" }, desc: "把文件挂到工单上" },
    { action: "upload_confirm", desc: "确认上传" },
  ],
};
```

真实项目里 `run` 会调用上传接口或文件选择桥；人工仍然可以用原生 file input。
两条路最后落到同一份业务实现。

## 日期选择器：五步，动态边界照样生效

```ts
const setDueFlow = {
  id: "set_due_date",
  kind: "write",
  desc: "把当前工单的回款日设为指定日期（打开 → 年 → 月 → 日 → 确认）",
  params: [
    { name: "year", label: "年", values: ["2025", "2026", "2027"] },
    { name: "month", label: "月", values: ["1", /* … */ "12"] },
    { name: "day", label: "日", type: "number", min: 1, max: 31 },
  ],
  steps: [
    { action: "open_due_picker", desc: "打开日期选择器" },
    { action: "due_year", args: { value: "{{year}}" }, desc: "选择年份" },
    { action: "due_month", args: { value: "{{month}}" }, desc: "选择月份" },
    { action: "due_day", args: { day: "{{day}}" }, desc: "选择日" },
    { action: "due_confirm", desc: "确认回款日" },
  ],
};
```

`due_day` 的 `max` 随年和月变化。外层参数只校验 1–31，所以 `2026-02-30` 能过外层；
第 4 步执行前再校验，发现 2 月只有 28 天：

```text
Flow set_due_date failed at step 4/5 (due_day): Parameter "day" must be <= 28 (几号); received "30"
```

回款日保持原值。这就是「逐步解析 + 每一步各自校验」的价值。

## 图表点选：一条带参数的动作

```ts
const inspectMonthFlow = {
  id: "inspect_month",
  kind: "read",
  desc: "查看某个月的金额明细（点图表 → 打开明细）",
  params: [{
    name: "month",
    label: "月份",
    type: "number",
    options: () => MONTHLY.map((point) => ({
      value: point.month,
      label: `${point.label}（¥${point.amount}）`,
    })),
  }],
  steps: [
    { action: "select_chart_point", args: { month: "{{month}}" }, desc: "点选这个月的柱子" },
    { action: "open_month_detail", desc: "打开这个月的明细" },
  ],
};
```

不要写「7 月」「8 月」…各一个动作：那会让动作数量随数据线性增长。
一条带动态选项的动作，模型看到的是此刻真实的月份与金额。

::: tip 只读意图与风险下限
`select_chart_point` 是 click，click 的风险下限是 `write`，所以它在快照里仍标 `write`。
外层 `inspect_month` 是 `flow`，下限是 `read`，快照里按只读展示。这是 fail-closed，不是 bug。
:::

## 变更证据：别忘了 `v-record`

流程成功后，回执里的 `changed` 只说「快照里看得见的变化」。
列表行没有 `v-record` 时，卡片确实换了列，但模型只能如实说「没有观察到变化」：

```vue
<article v-for="ticket in ticketsIn(column.id)" :key="ticket.id" v-record="ticket">
<!-- 归档后卡片会卸载；详情区再登记一次，让证据接棒 -->
<section class="detail" v-record="selected">
```

同一个 id 允许多份声明：快照取第一份，第一份注销后下一份生效。

```json
{
  "ok": true,
  "flow": { "completed": 2, "total": 2 },
  "changed": {
    "observed": true,
    "records": { "updated": [{ "id": "T-1002", "fields": ["column"] }] }
  }
}
```

## 验证

```bash
pnpm --filter @plingjs/case-025-vue-workspace-sequences test
```

钉住的断言：

1. hover 注册为 `primitive: hover` / `kind: read` / `approval: none`；
2. 菜单项在 hover 之前不存在，`archive_current` 2/2 步后才出现并归档；
3. `move_ticket` 2/2 步，DOM 换列，`changed` 指出 `column` 变了；
4. 日期 5/5 步成功；`2026-02-30` 在第 4/5 步失败且回款日不变；
5. 上传 3/3 步成功；
6. 图表 2/2 步成功，明细按钮在点选之前不存在；
7. 演示里五条任务各产生 1 次流程调用，「最近操作」各 1 行。
8. 勾选「下一次选日失败」后：第 4 步返回带 `resume` 的 `STEP_FAILED`，
   `pling_resume_flow` 只重试第 4/5 步并成功（见[流程失败续跑](/guide/resume)）。

## 已知限制

- 纯 CSS `:hover` 菜单不会被合成事件展开；给 `run` 或改成 click。
- hover 不派发离开事件；关闭由业务流程决定。
- 上传只传「文件描述」；真实字节由你的上传接口处理。
- 拖拽走业务语义（选中 → 放入）；页面若没有对应函数，需要先补一个。
- 换一个日期选择器 UI 库，`steps` 要按那套 DOM 的动作改写。
- 图表需要页面提供稳定的数据身份（月份 / 系列），否则先用 `options` 补上。
- 目前只有 Vue 适配器；`hover` 原语在 `@plingjs/core`，其他适配器可直接复用。

完整案例：`cases/025-vue-workspace-sequences`；教程：`cases/025-vue-workspace-sequences/docs/TUTORIAL.md`；
设计出处：`docs/PERCEPTION-01.md` §23；续跑部分见 §24 与[流程失败续跑](/guide/resume)。
