# 单元素操作的序列化

> 目标读者：页面里有拖拽、上传、日期选择器、图表、悬浮菜单的人。
> 前置：案例 023（复合动作 `steps`）、案例 024（参数语义）、主教程
> [`docs/GUIDE.md`](../../../docs/GUIDE.md) §3.10 / §3.11，设计文档
> [`docs/PERCEPTION-01.md`](../../../docs/PERCEPTION-01.md) §23。

## 介绍

### 复杂控件的问题不是「缺原语」，而是「缺序列」

早期很容易得出一个结论：拖拽、上传、日期选择器、图表点选都很难，所以应该给每种控件
造一个专用原语。但把它们拆开看，真正的难点不在「最后那一下」：

| 控件 | 人实际做了什么 |
| --- | --- |
| 拖拽 | 按住卡片 → 移到另一列 → 松开 |
| 上传 | 打开上传面板 → 选文件 → 确认 |
| 日期选择器 | 打开 → 选年 → 选月 → 选日 → 确认 |
| 图表点选 | 点某根柱子 → 再点「查看明细」 |
| 悬浮菜单 | 指针移到「更多」→ 菜单出现 → 点菜单项 |

它们都是**一串已经存在的动作**。真正需要新增的浏览器能力只有一个：hover。
其余控件如果再各造一个原语，会带来三个问题：

1. 原语表爆炸，模型要学的新动词越来越多；
2. 每个原语都要重新实现权限、可用性、确认、审计、变更证据；
3. 页面有自己的业务实现（拖拽调 `moveTicket`、上传调后端接口），原语反而绕过了它。

### 这一版的答案

> **一个动作 + `steps` 序列 + 业务注入。hover 是唯一新增的原语。**

- 拖拽：`move_ticket` = 选中 → 放入；
- 上传：`upload_attachment` = 打开 → `attach_file` → 确认；
- 日期：`set_due_date` = 打开 → 年 → 月 → 日 → 确认；
- 图表：`inspect_month` = 点某月 → 打开明细；
- 悬浮菜单：`archive_current` = hover → 点归档。

对模型，每条都是**一个带「流程: N 步」标签的 tool**；内部仍然逐步解析、逐步校验、
一次确认、一份 `changed`。

### 案例页面：工单工作台

左半边是业务页面，右半边（浮窗）是 agent 入口。五类控件都在同一页里：

- 看板：三列工单，可人工拖拽；
- 详情：回款日选择器、附件上传、近六个月金额图表；
- 右上角「更多」：hover 才展开的菜单。

业务侧接入框架的改动只有：

```vue
<!-- 一行数据登记成记录（让 changed 看得见列变化） -->
<article v-for="ticket in ticketsIn(column.id)" :key="ticket.id" v-record="ticket">
```

```vue
<!-- 动作挂在容器上：普通动作 + 流程动作 -->
<section v-tool="[selectTicketAction, dropColumnAction, moveTicketFlow]">
<section v-tool="[archiveCurrentFlow, printCurrentFlow, setDueFlow, uploadFlow, inspectMonthFlow]">
```

没有任何 `src/core`、`src/tool`、`src/adapters` —— 业务只写 `v-tool` / `v-record`。

## 快速上手

```bash
pnpm --filter @plingjs/case-025-vue-workspace-sequences dev
# http://localhost:5173/demo/
```

演示默认用脚本模型（不联网、不花钱、每次一样）。打开浮窗，依次点这些任务：

1. **把「导出报表字段缺失」移到处理中**
   - 1 次 `move_ticket`、2/2 步；
   - 卡片从「待处理」换到「处理中」；
   - 「最近操作」1 行，点开是「选中 → 放入」两步；
   - 回执的 `changed` 说 `T-1002` 的 `column` 变了。
2. **归档当前工单**
   - 1 次 `archive_current`、2/2 步；
   - 第 1 步 hover 之前，`archive_ticket` **根本不在动作清单里**；
   - hover 之后菜单出现，第 2 步才解析得到它。
3. **把回款日设为 2026-11-30**
   - 1 次 `set_due_date`、5/5 步；
   - 日期选择器打开、选年、选月、选日、确认；
   - 选 `2026-02-30` 会在第 4/5 步被拒（那一天不存在）。
4. **上传附件 invoice.pdf**
   - 1 次 `upload_attachment`、3/3 步；
   - 附件由业务注入，不是伪造 `input[type=file]`。
5. **查看 10 月的金额明细**
   - 1 次 `inspect_month`、2/2 步；
   - 图表只有一条带动态选项的动作，没有「7 月 / 8 月 / …」六个动作。

右上角「演示控制台」能看到：hover 原语、所有流程的步数、业务侧审计。
浮窗「最近操作」里每条任务只有 1 行 —— 一次业务操作一份账。

## 详细功能

### 1. hover：唯一新增的原语

```vue
<button
  v-tool="{ id: 'open_more_menu', desc: '把指针移到「更多」上，展开菜单',
            action: 'hover', kind: 'read' }"
  @mouseenter="menuOpen = true"
>更多</button>
```

执行时依次派发四个事件：

```text
pointerover（冒泡）→ pointerenter（不冒泡）→ mouseover（冒泡）→ mouseenter（不冒泡）
```

为什么要四个都发：Vue 的 `@mouseenter`、组件库的 `@mouseover`、现代组件的 pointer 事件
都可能存在；只发一个会漏掉一部分页面。

三条边界：

- **只送「进入」，不自动送「离开」**。菜单要保持打开，下一步才能点它；关闭由业务流程决定。
- **hover 作用在声明元素本身**，不会自动改投内层元素 —— `mouseenter` 不冒泡，改投会让
  挂在包装层上的处理器收不到。要投到内层就用显式 `target`。
- **纯 CSS `:hover` 不会被合成事件展开**。`:hover` 是浏览器的指针状态，不是 JS 事件。
  这类控件给一条 `run`（直接改菜单状态），或者改成 click 语义。
- 省略 `kind` 时仍按 fail-closed 视为 `write`；想标成只读要显式写 `kind: 'read'`。

### 2. 拖拽：选中 → 放入，和人工拖拽共用业务函数

人工拖拽：

```vue
<article draggable="true" @dragstart="dragStart($event, ticket.id)">
<div class="column" @dragover.prevent @drop="dropOn(column.id)">
```

agent 路径：

```ts
const selectTicketAction = {
  id: "select_ticket",
  desc: "选中一张工单卡片（只改变当前查看对象，不改业务数据）",
  params: [{ name: "ticket", label: "工单", options: () => /* 当前可见工单 */ }],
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

关键点：`dropOn` 和 `drop_into_column` 调的是同一个 `moveTicket`。
不存在「人工拖拽能做的事，agent 做不了」，也不存在两套状态。

为什么不让 agent 模拟 pointer 手势：`dragstart` / `dragover` / `drop` 依赖浏览器的
拖拽会话（`DataTransfer`、指针捕获、命中测试），脚本合成的序列既不可靠也不可移植。
「选中 + 放入」是业务语义，恰好也是人真正想表达的那件事。

### 3. 上传：浏览器不允许脚本选文件

```ts
const attachFile = {
  id: "attach_file",
  kind: "write",
  desc: "把一份附件挂到当前工单（业务注入：不模拟 file input）",
  params: [
    { name: "name", label: "文件名，例如 invoice.pdf", minLength: 1, maxLength: 60,
      pattern: /^[^/\\]+$/ },
    { name: "size", label: "字节数（可选）", type: "number", min: 1,
      max: 50 * 1024 * 1024, optional: true },
  ],
  run: (args) => addAttachment(String(args.name), Number(args.size ?? 1024)),
};

const uploadFlow = {
  id: "upload_attachment",
  kind: "write",
  desc: "给当前工单上传一份附件（打开面板 → 挂上文件 → 确认）",
  params: [{ name: "name", label: "文件名，例如 invoice.pdf", minLength: 1, maxLength: 60 }],
  steps: [
    { action: "open_upload_panel", desc: "打开上传面板" },
    { action: "attach_file", args: { name: "{{name}}" }, desc: "把文件挂到工单上" },
    { action: "upload_confirm", desc: "确认上传" },
  ],
};
```

为什么不是「upload 原语」：

- 浏览器安全模型禁止脚本给 `<input type=file>` 赋值，也禁止读取本地文件内容；
- 真实项目里文件往往来自上传接口、文件选择桥、拖入的文件对象；
- 这些都属于业务，框架只负责「把文件交给你的函数」。

人工仍然可以用原生 file input；agent 走业务注入。两条路最后调同一个 `addAttachment`。

### 4. 日期选择器：五步都是页面已有的动作

```ts
const setDueFlow = {
  id: "set_due_date",
  kind: "write",
  desc: "把当前工单的回款日设为指定日期（打开 → 年 → 月 → 日 → 确认）",
  params: [
    { name: "year", label: "年", values: ["2025", "2026", "2027"] },
    { name: "month", label: "月", values: ["1", "2", /* … */ "12"] },
    { name: "day", label: "日", type: "number", min: 1, max: 31 },
  ],
  steps: [
    { action: "open_due_picker", desc: "打开日期选择器" },
    { action: "due_year", args: { value: "{{year}}" }, desc: "选择年份" },
    { action: "due_month", args: { value: "{{month}}" }, desc: "选择月份" },
    // 选日可能是一次网络请求；重复选同一个日期不会多出业务数据 → 幂等
    { action: "due_day", args: { day: "{{day}}" }, desc: "选择日", idempotent: true },
    { action: "due_confirm", desc: "确认回款日" },
  ],
};
```

**逐步解析**在这里很关键：`due_year` / `due_month` / `due_day` / `due_confirm`
在日期选择器打开之前根本不存在。流程不会在第 1 步就去解析后面四步。

**动态边界在流程内部也生效**：`due_day` 的 `max` 是 `daysInMonth(年, 月)`。
传 `2026-02-30` 时，外层参数只校验 1–31，能通过；第 4 步 `due_day` 执行前再校验，
发现 2 月只有 28 天，返回：

```text
Flow set_due_date failed at step 4/5 (due_day): Parameter "day" must be <= 28 (几号); received "30"
```

回款日保持原值，不会写进一个不存在的日期。

注意 `due_day` 上的 `idempotent: true`：它和「动态边界」是两件不同的事。
边界校验失败发生在执行前，本来就可以安全重试；`idempotent` 是为**执行中失败**
（例如选日时调了一次接口、接口超时）准备的，见下面第 7 节。

### 5. 图表点选：一条带参数的动作，不是 N 个点动作

```ts
const selectChartPoint = {
  id: "select_chart_point",
  desc: "点选图表里的某个月份",
  params: [{
    name: "month",
    label: "月份",
    type: "number",
    options: () => MONTHLY.map((point) => ({
      value: point.month,
      label: `${point.label}（¥${point.amount}）`,
    })),
  }],
  run: (args) => selectMonth(Number(args.month)),
};

const inspectMonthFlow = {
  id: "inspect_month",
  kind: "read",
  desc: "查看某个月的金额明细（点图表 → 打开明细）",
  params: [/* 同上 */],
  steps: [
    { action: "select_chart_point", args: { month: "{{month}}" }, desc: "点选这个月的柱子" },
    { action: "open_month_detail", desc: "打开这个月的明细" },
  ],
};
```

如果每个月写一个动作，会有 6 个 id，明年变成 12 个；而且每个都要单独写说明。
带 `options()` 的一条动作把「有哪些月份、金额多少」放进一个参数里，
模型看到的是**此刻真实的选项**。

注意：`select_chart_point` 声明了只读意图，但它是 `click` 原语，
而 `click` 的风险下限是 `write`（fail-closed）。真正只读的是外层流程 `inspect_month`
（`flow` 的下限是 `read`）。这不是 bug，是「原语下限不能更松」的规则。

### 6. `v-record`：流程成功了，也要看得见改了什么

```vue
<article v-for="ticket in ticketsIn(column.id)" :key="ticket.id" v-record="ticket">
<section class="detail" v-record="selected">
```

一行声明换来两件事：

- 模型能读到每张工单的 `title` / `customer` / `column` / `amount` 等字段；
- 流程成功回执里的 `changed` 能指出 `T-1002` 的 `column` 变了。

没有 `v-record` 时，`move_ticket` 仍然会成功、卡片仍然会换列，但回执只能说
「没有观察到变化」——模型会如实转述成「可能没生效」。这会让用户以为 agent 失败了。

为什么详情区也要登记一次：**归档后卡片会从看板卸载**，卡片上的 `v-record` 跟着消失；
如果之后还要上传附件、打印、改回款日，就没有记录可比对了。框架允许同一个 id 有多份声明：
快照取第一份，第一份注销后下一份自动接棒。

```json
{
  "ok": true,
  "flow": { "completed": 2, "total": 2 },
  "changed": {
    "observed": true,
    "records": {
      "added": [],
      "removed": [],
      "updated": [{ "id": "T-1002", "fields": ["column"] }]
    }
  }
}
```

### 7. 流程失败后，从失败的那一步继续

五步流程在第 4 步失败时，前 3 步已经生效。如果 agent 把整条流程重跑一遍，
搜索、开弹窗、选年月都会重做；如果失败的是「保存 / 提交」，还会重复写数据。

失败回执里带一个续跑句柄：

```json
{
  "error": {
    "code": "STEP_FAILED",
    "message": "Flow set_due_date failed at step 4/5 (due_day): ……",
    "resume": {
      "runId": "run-1",
      "flowId": "set_due_date",
      "failedAt": 4,
      "total": 5,
      "from": 4,
      "remaining": ["due_day", "due_confirm"]
    }
  }
}
```

模型把 `runId` 原样填回框架动态暴露的动作：

```json
{ "runId": "run-1" }
```

`pling_resume_flow` 只执行第 4、5 步，返回的 `flow` 仍是完整 5 步账本，
`changed` 是整次业务操作的前后 diff。

**哪些失败能续跑？**

| 失败发生时 | 错误码 | 给 `resume` |
| --- | --- | --- |
| 还没执行 `run` | `ACTION_NOT_FOUND` / `INVALID_ARGS` / `INVALID_PARAMS` / `ACTION_UNAVAILABLE` / `PERMISSION_DENIED` | ✅ |
| 已经执行 `run` | `EXECUTION_FAILED` / `EXPECTATION_FAILED` | 仅该步 `idempotent: true` |

本案例的演示开关会抛一次 `EXECUTION_FAILED`（模拟日历服务抖了一下）：

```ts
{ action: "due_day", args: { day: "{{day}}" }, idempotent: true }
```

因为重复选同一天是幂等的，所以允许从第 4 步重试。把 `idempotent` 去掉，
框架就不会给 `resume`，而是要求 agent 先观察页面、再手动补做。

可见性也跟着走：没有失败流程时，`pling_resume_flow` 不在动作清单里；
出现句柄后自动出现；续跑成功 / 句柄过期后自动消失。

**手测**：勾选「下一次选『日』故意失败（演示续跑）」，然后点浮窗里的
「回款日 2026-11-30（第一次选日失败，自动续跑）」。右侧控制台的「续跑句柄」会短暂出现。

## API 参考

### `action: "hover"`

```ts
v-tool="{
  id: 'open_more_menu',
  desc: '把指针移到「更多」上，展开菜单',
  action: 'hover',
  kind: 'read',
}"
```

- 原语：`hover`（`Primitive` 新增）；
- 参数：`{}`；
- 风险下限：`read`；省略 `kind` 仍按 `write`（fail-closed）；
- 目标：默认是声明元素本身；不会自动定位内层元素；
- 事件：`pointerover` / `pointerenter` / `mouseover` / `mouseenter`，不派发离开事件。

### 单元素序列

```ts
{
  id: 'move_ticket',
  kind: 'write',
  desc: '……',
  params: [/* 参数 */],
  steps: [
    { action: 'select_ticket', args: { ticket: '{{ticket}}' }, desc: '选中这张工单' },
    { action: 'drop_into_column', args: { column: '{{column}}' }, desc: '放进目标列' },
  ],
}
```

- 步骤只能引用**已经注册**的动作 id；
- 第 N 步的 id 在跑到它时才解析（弹窗 / 菜单里的动作可以后出现）；
- 整条流程一次确认（风险取步骤最严那档）、一份 `changed`；
- 失败时返回 `STEP_FAILED`，说明第几步失败、前几步已经生效。

### 步骤级选项

| 字段 | 默认 | 作用 |
| --- | --- | --- |
| `optional` | `false` | 失败不中断流程（记为跳过） |
| `idempotent` | `false` | 执行中失败后，是否允许 `pling_resume_flow` 重试这一步 |

### `pling_resume_flow`

```json
{ "runId": "run-1" }
```

- 参数：`runId`（必填，照抄 `STEP_FAILED.error.resume.runId`）；
- 只在有失败流程时出现在快照里；
- 只执行失败那一步及之后，不重放前面已成功的步骤；
- 成功后句柄失效，动作从快照消失。

### 业务注入

上传这类「浏览器不给脚本碰」的能力，不写原语，写 `run`：

```ts
v-tool="{
  id: 'attach_file',
  desc: '把一份附件挂到当前工单（业务注入：不模拟 file input）',
  params: [{ name: 'name', label: '文件名' }],
  run: (args) => addAttachment(String(args.name)),
}"
```

`run` 让保真度变成 `high`：开发者担保这次调用一定走真实业务路径。

## 验证

```bash
# 原语与序列
pnpm --filter @plingjs/case-025-vue-workspace-sequences test sequences

# 端到端（脚本模型，不联网）：每条任务 1 次流程调用、最近操作 1 行
pnpm --filter @plingjs/case-025-vue-workspace-sequences test demo-dock

# 全量离线
pnpm --filter @plingjs/case-025-vue-workspace-sequences test

# 真模型（opt-in，会花 token）
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-025-vue-workspace-sequences test real-model
```

`sequences.test.ts` 钉住的断言：

1. `open_more_menu` 注册为 `primitive: hover` / `kind: read` / `approval: none`；
2. 菜单项在 hover 之前不在注册表里，跑完 `archive_current` 后卡片消失；
3. `move_ticket` 两步完成，DOM 真的换列，`changed` 指出 `T-1002` 的 `column`；
4. 日期 5 步成功；`2026-02-30` 在第 4/5 步失败，提示 `must be <= 28`，回款日不变；
5. 上传 3 步成功，附件标记已上传；
6. `inspect_month` 2 步成功，明细按钮在点选之前不存在。
7. 勾选「下一次选日失败」后：第 4 步返回 `STEP_FAILED` 且带 `resume`；
   快照出现 `pling_resume_flow`；续跑 5/5 步成功，回款日写入，续跑动作从快照消失。

`demo-dock.test.ts` 钉住：五条演示任务各产生 **1 次**流程调用，「最近操作」各 **1 行**。

真模型实测（`deepseek-chat`，2026-10）：
「把「导出报表字段缺失」移到处理中」→ 1 次 `move_ticket`、2/2 步；回复确认已移到处理中列。

## 已知限制

- **纯 CSS `:hover` 菜单**：合成事件不会改浏览器的指针状态，`:hover` 样式不会展开。
  给一条 `run` 改业务状态，或改成 click。
- **hover 不派发离开事件**：菜单会保持打开。需要关闭时由业务流程显式关。
- **上传只处理「文件描述」**：`attach_file` 接收文件名 / 大小；真实字节由你的上传接口处理。
- **拖拽没有模拟手势**：走「选中 → 放入」的业务动作；如果页面没有对应的业务函数，
  需要先补一个（这也是人做这件事的语义）。
- **日期选择器支持的是当前页面的选择器结构**：换一个 UI 库（例如弹出日历面板）时，
  `steps` 要按那套 DOM 的动作改写；这正是流程该做的事。
- **图表点选依赖页面暴露「某个月」这个参数**；如果柱子没有稳定的数据身份，
  先把月 / 系列等信息补进 `options`。
- **`click` 原语下限是 `write`**：只改查看状态的 click（选卡片、点图表）在快照里仍标 `write`；
  需要只读语义时，用外层 `flow`（下限 `read`）包一层。
- **续跑只支持顶层流程**：嵌套流程失败时外层还有剩余步骤，这一版不提供联合续跑，
  错误信息会要求手动补做。
- **续跑句柄只在当前页面会话有效**：刷新 / 重建执行器后消失；
  同一个 `flowId` 再次失败会替换旧句柄。
- 本案例只演示 Vue 适配器；hover 原语位于 `@plingjs/core`，其他适配器可直接复用。

## 进一步阅读

流程的代价、可逆性和按目标行收敛证据，见 `docs/PERCEPTION-01.md` 中关于复合动作与续跑的设计记录。
不可重试步骤需要更细的恢复建议时，应优先把业务规则写进动作的 `available`、`expect` 与错误信息，
而不是让 Agent 猜测整个流程是否还能安全重跑。
