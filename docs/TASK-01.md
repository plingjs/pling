# TASK-01 · Guided Tasks 与引用的设计契约

> 日期：2026-11-04
> 状态：P0 垂直切片已落地；本文记录当前契约与仍需收敛的边界
> 范围：`@plingjs/agent` 的任务运行模型、适配器任务渲染（工作区 / 对话卡）、引用查找与 API-backed 能力

## 0. 一句话

Pling 的下一层不是更多工具，而是**让用户完成任务**：
先知道能做什么，再用最少输入启动，执行时看得见计划与当前步骤，结束时知道改了什么。

这层叫 **Guided Tasks**。它复用现有动作注册表、执行器、审批、人工接力、敏感数据与审计，
不创建一个平行运行时。

## 1. 为什么需要它

当前 Pling 已经有动作、记录、区域、状态、页面身份、确认、handoff、连续性、Surface 和评测。
但真实产品里仍然会出现三处断层：

1. **用户不会提问**：空白聊天框要求用户先学会写 prompt。
2. **业务动作跨很多步骤**：开通课程、发卡、排课不是单个按钮，但用户只关心结果。
3. **ID 不是用户语言**：`studentId`、`courseId` 由页面选择或搜索产生，不应让用户或模型猜。

Guided Tasks 负责把「用户意图 → 字段 → 步骤 → 结果」组织起来；底层执行仍然走现有 action。

## 2. 不做什么

- 不把业务任务放进 `@plingjs/core`。
- 不做通用自主 Planner；常见任务走确定性步骤，Agent 处理模糊意图和异常。
- 不要求每个 API 参数都配 lookup。
- 不让 UI 和 Agent 各写一套搜索。
- 不做第二套权限、确认或执行器。
- 不强制所有旧 demo 改成任务模式。

## 3. 核心模型

### 3.1 TaskDefinition

任务定义是应用自己的数据，不是框架业务：

```ts
interface TaskDefinition {
  id: string;
  title: string;
  description?: string;
  objective?: string;
  constraints?: readonly string[];
  successCriteria?: readonly string[];
  requiresRecord?: boolean;
  examples?: readonly string[];
  fields?: readonly TaskField[];
  risk?: "read" | "write" | "danger";
  steps?: readonly TaskStep[];
  prompt?: string | ((values: TaskValues) => string);
  confirm?: boolean | "always";
}
```

`objective` / `constraints` / `successCriteria` 把任务从“字段脚本”提升为可对话的目标：
`fields` 是当前工作记忆，不等于必须按顺序问完的问题清单；`steps` 只用于可以确定性执行的业务写入；
没有 `steps` 时用 `prompt` 进入 Agent 模式。
任务定义不直接执行 DOM，也不 import 框架。
`requiresRecord: true` 表示任务必须由详情页或表格行提供页面记录后才能启动；通用任务列表只把它显示成入口，不能在没有上下文时直接执行。

### 3.2 TaskField

字段只描述**用户真正需要决定的东西**，不是数据库列：

```ts
interface TaskField {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "boolean" | "date" | "select" | "lookup";
  optional?: boolean;
  placeholder?: string;
  help?: string;
  defaultValue?: TaskValue;
  values?: readonly TaskChoice[];
  recommended?: TaskValue;
  lookup?: (query: string, context: TaskLookupContext) => Promise<readonly TaskChoice[]> | readonly TaskChoice[];
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  validate?: (value: TaskValue, values: TaskValues) => string | null | undefined;
  searchAction?: string;
  minChars?: number;
  agentWritable?: boolean;
}
```

- 小集合（会员卡模板、老师）用 `values`。
- 大集合（学员、课程）用 `lookup`，同一份搜索实现供 UI 和 Agent 使用。
- `searchAction` 指定该 lookup 暴露给助手的只读动作 id；省略时使用 `search_<name>`。多个任务共享同一搜索实现时要显式复用同一个 id。
- `minChars` 默认按 1 处理，界面与搜索动作使用同一阈值。
- `recommended` 是用户明确委托选择时的建议值，不是自动写入值。
- `agentWritable: false` 表示页面专属字段（上传、验证码、签名等），模型不能通过任务动作写入。
- `min` / `max` / `minLength` / `maxLength` / `pattern` 是值级约束，`validate(value, values)` 是业务级约束。
  它们在模型值写入任务快照**之前**执行；任一项失败时整次更新都不写入，避免页面出现半截状态。
- `validate` 只校验一个已经提出的值，不负责识别意图、不产生副作用；页面直接输入仍要执行同一套业务不变量。
- 当前页面已经选中的记录，通过 `TaskBinding` 传入，不暴露成字段。
- `shopId`、操作人、时间等由宿主/服务端推导，不进入用户表单。

### 3.3 TaskStep

步骤只引用已注册 action：

```ts
interface TaskStep {
  id?: string;
  label: string;
  summary?: string;
  action: string;
  args?: Record<string, unknown> | ((values: TaskValues, binding: TaskBinding) => Record<string, unknown>);
  optional?: boolean;
  handoff?: boolean | string;
}
```

`label` 和 `summary` 是给人看的；原始 action id 只用于执行与调试。
参数既可以是模板对象，也可以从本次字段值与页面绑定计算。
`handoff` 表示这一步需要人接手；运行先进入 `waiting`，再由现有接力机制完成。

### 3.4 TaskRun

状态机固定为：

```text
collecting → ready → planned → running → verifying → done
                         │           ├→ waiting（确认/人工接力）
                         │           ├→ failed
                         │           └→ cancelled
                         └→ waiting（任务级确认）
```

- `collecting`：还缺必填字段。
- `ready`：字段已齐，可以规划或运行。
- `planned`：运行顺序已冻结，尚未执行第一步。
- `running`：正在调用动作。
- `verifying`：动作已返回，正在等待或执行结果验证。
- `waiting`：需要任务级确认（`waitingFor: "confirmation"`）或人工接力（`waitingFor: "handoff"`）。
- `done` / `failed` / `cancelled`：终态。

`TaskRunSnapshot` 包含：

- 当前字段值；
- 每一步的 `pending / running / ok / skipped / failed`；
- 启动时绑定的页面记录；
- 暂停原因 `waitingFor` 与任务级确认状态；
- 当前错误、开始/结束时间；
- Agent 模式的 prompt（如果有）。

适配器只消费这一份快照，不重新推导状态。

### 3.5 TaskBinding 与当前记录

`TaskBinding` 是页面事实，不是用户输入：

```ts
interface TaskRecordBinding {
  id: string;
  label?: string;
}

interface TaskBinding {
  record?: TaskRecordBinding;
}
```

`start(id, values, binding)`、`panel.open(taskId, values, binding)` 与 `TaskStep.args(values, binding)` 使用同一份绑定。课程工作台的备注任务因此只问备注，不需要用户或模型填写 `lessonId`。

`requiresRecord: true` 且没有非空 `binding.record.id` 时，控制器拒绝启动。绑定只解决"操作哪条记录"，不构成权限；执行器与服务端仍要校验归属、作用域与写权限。

### 3.6 TaskCatalog 与激活方式

任务定义不等于任务一直出现。`@plingjs/agent` 的 `createTaskCatalog()` 负责把“此刻哪些任务合法”集中起来：

```ts
pling.task.define({
  definition: courseTask,
  guide: courseGuide,
  controller,
  route: "/courses",
  scope: "create-course-form",
  autoStart: true,
  onCommand,
});
```

- `route` / `scope` 声明上下文；两者都不写表示全局任务。
- `autoStart` 控制上下文匹配时是否自动展示。
- 同一时刻只有一个 active guide；显式激活覆盖自动任务，上下文消失时清除显式激活。
- `deactivate()` 后，同一上下文不会立刻重新拉起；路由或可用任务集合变化后才恢复。

当前支持两条进入路径：

1. **上下文自动激活**：弹窗、详情页或路由进入时自动展示。
2. **助手主动开启**：模型从当前可用任务中选择，调用窄动作 `pling_start_task`，并可带入用户已经说出的字段值。

`pling_start_task` 只接受当前可用任务 id；`values` 只接受该任务声明过的字段。未知 id 或字段返回 `INVALID_ARGS`。动作是只读的：启动任务不会绕过任务步骤对应的动作、执行器、确认或审计。

任务 active 后，模型还会收到 `objective`、`constraints`、`successCriteria`、当前字段值、缺口、当前步骤与可用动作。
它不是一份“下一步必须问什么”的脚本，而是每轮重建的工作记忆。模型可以回答用户的问题而不写任何字段，也可以只更新用户明确补充、修正或委托的一项。

更新工作记忆使用另一个窄动作 `pling_update_task`：

```json
{ "task": "course.create", "values": { "cards": "月卡" }, "clear": [] }
```

- 只能更新当前 active task，且终态任务不可再更新；
- 只接受定义过的字段，`agentWritable: false` 的页面专属字段会被拒绝；
- 只修改 `TaskRun.values`，不会直接执行 `create_course`；
- 页面订阅任务快照后可把变化同步回原表单；真正的业务写入仍走执行器、确认、审计和回读。

`TaskCatalog.updateActionId` 暴露实际绑定的更新动作 id，原因与 `actionId` 相同：多个运行时共享注册表时，id 可能带后缀。

`ActiveGuidedTask.startedBy` 记录这次运行来自 `page` 还是 `agent`，便于诊断和后续策略。当前**不允许模型自由生成 TaskDefinition**。未来若支持动态任务，仍须先注册模板、校验字段与步骤，再由用户确认后进入同一目录。

#### 模型可调用的页面控制工具

模型不仅能看到任务，还能调用四个由页面实现、但不执行业务写入的控制动作：

| 工具 | 作用 | 启用条件 |
| --- | --- | --- |
| `pling_focus_field` | 把声明的字段滚进视野并高亮，不写值 | 引导声明了字段 |
| `pling_review_task` | 打开页面自己的只读核对 | `guide.agent.review` |
| `pling_propose_save` | 打开页面确认面，不执行写入 | `guide.agent.proposeSave` |
| `pling_cancel_task` | 结束引导，不回滚已写入页面的值 | `guide.agent.cancel` 或可见的 `guide.cancel` |

这些工具**没有隐藏默认命令**。引导没有显式声明时，对应工具不会出现在模型上下文里，调用也会返回 `ACTION_UNAVAILABLE`，避免“按钮点了没反应”的空动作。`guide.agent.focusField(field)` 可以覆盖默认的 `focus-<field>` 命令，但目标仍必须是引导声明的字段。

`pling_propose_save` 只发出页面命令。页面可以打开自己的确认弹窗、重新读取表单、执行 `create_course` 与回读；模型在用户确认之前不得宣称保存成功。确认仍然只属于人。

#### Agent-first，不做页面侧意图分类器

任务层不要求页面先写一套正则或关键词表来“猜”用户说了什么。模型读取任务目标、字段、当前值、缺口与引导阶段，再用 `pling_update_task` 写入它从整段话里理解到的值；页面只负责值校验、权限、确认和真正的业务写入。这样开发者不需要维护第二套自然语言语法，遇到问句、修正、分叉或放弃时也不会被死流程带偏。

`beforeSend` 之类的本地快路径仍然可以存在，但只适合含义明确、范围很窄的确定性命令；它不是自然语言录入的默认入口。若页面必须本地处理，也要把“识别意图”和“校验值”分开：前者交给模型，后者留在页面。

## 4. 引用与查找

### 4.1 用户不接触 ID

用户说“给李娜发卡”，模型/界面不应该要求 `studentId`。推荐链路：

```text
search_students("李娜")
  → 两个候选人（带脱敏手机号）
  → 用户选择 studentRef
  → get_student_cards({ studentRef })
```

写入类动作同样使用 `studentRef`、`courseRef`、`cardTemplateRef`。
ref 属于当前店铺/会话，执行前仍由服务端校验权限、归属和有效期。

### 4.2 查找的四种来源

| 来源 | 例子 | 做法 |
| --- | --- | --- |
| 当前页面选择 | 学员详情页、表格行 | 上下文绑定动作，不传 ID |
| 小型封闭集合 | 会员卡模板、老师 | `values` |
| 大集合查找 | 学员、课程 | `lookup` + 搜索动作 |
| 服务端事实 | shopId、操作人、创建时间 | 服务端推导，不暴露字段 |

### 4.3 歧义规则

- 重名时不默认选第一个；
- 写操作必须由用户明确选择；
- 只读查询可以返回多个候选；
- 找不到时说明“没找到”，不编造 ref；
- 服务端必须再次解析 ref，不把前端选择当成授权。

### 4.4 查找动作

`registerTaskLookupActions(host, controller.list())` 会为带 `lookup` 的字段注册窄范围只读动作：

```ts
surface: search_students({ query })
  → { query, minChars?, choices: TaskChoice[] }
```

界面和模型调用同一个 `field.lookup`，最多返回 50 个候选。动作只读，不暴露整表查询，也不会跳过最终写操作的审批与作用域检查。

## 5. API 与 UI 双执行

Guided Tasks 不规定底层是 UI 还是 API：

```text
TaskStep.action
  ├─ UI action：现有元素声明/模拟
  └─ function action：业务服务/只读 API
```

选择原则：

- **查询**优先只读 API，快、稳、省 token。
- **写入**优先应用业务服务/API，保留原校验与副作用。
- **视觉、上传、验证码、拖拽**继续走 UI。
- **批量**服务端预检 + 用户确认 + 幂等提交。
- 动作成功后用现有 `expect`/read-after-write 验证，不把 HTTP 200 当作业务成功。
- 不暴露通用 `fetch`、SQL 或任意 endpoint。

同一个 action 可以先接 UI，稳定后换成 API；模型契约和任务定义不变。

## 6. 人类可读层

动作 `desc` 主要给模型；任务界面还需要人话：

- 当前步骤：`正在检查时间段冲突`
- 为什么：`避免覆盖已有课程`
- 结果：`已创建课程，正在核对老师与会员卡`
- 原始 id / 参数：只在调试面板出现

动作声明已有可选 `label`、`summary`、`examples`、`risk`、`successHint` 与 `playbook`。
普通任务界面优先使用这些字段与 TaskStep 的 `label` / `summary`；原始动作 id、参数和返回结构只留在调试面板。

任务级确认与动作级审批不是一回事：

- `TaskDefinition.confirm` 让人在开始确定性步骤前确认整条计划。
- 动作自身的 `confirm` / 风险等级仍由执行器处理，不能被任务级确认替代。
- `handoff` 步骤交还页面或人工操作，任务外层不能把它记成自动完成。

### 6.1 紧凑操作行

任务走到“下一步只有几个动作”时，不应该每条动作都做成一张卡。共享的 `GuideActionItem` 只保留四类信息：短动作、业务命令、可选类型、长推荐的单行预览。

- **长推荐不进 `label`**：按钮宽度一旦由业务文案决定，操作行就会换行、挤压对话，用户也分不清“建议”与“已写入”。
- **也不只截断**：用户点之前必须知道点完会填什么。完整值同时留在聊天正文、`title` 与 `aria-label`，按钮只回答“点它会做什么”。
- **命令仍是宿主的**：渲染器发回 `command` 就结束；写字段、定位、调用执行器都由页面决定。
- **只实现一次**：渲染器在 `@plingjs/dom`，Vue 与 React 只是生命周期外壳，折行、省略、焦点和禁用态不会三端漂移。

推荐值永远只是建议。用户点击后才写入；用户直接在页面改，下一次引导读到的是页面新值；最终业务写入仍走 `create_course` 与现有执行器。

## 7. 包边界与 API 落点

| 包 | 落点 |
| --- | --- |
| `@plingjs/agent` | TaskDefinition / TaskRun / TaskController / 状态快照；不依赖框架 |
| `@plingjs/core` | 现有 action/registry/executor；不新增业务任务概念 |
| `@plingjs/dom` | 框架无关的紧凑操作行 `createGuideActions`；只渲染动作，不执行任务 |
| `@plingjs/vanilla` | 共享 DOM 任务渲染：`createTaskPanel` 工作区与 `createTaskCard` 对话卡；lookup 选择器、进度/结果视图 |
| `@plingjs/react` | 现代 Hooks 任务组件；React 16.3–16.7 复用 legacy/DOM 路径 |
| `@plingjs/vue` | 任务组件、lookup 字段、`v-task-*` 适配 |
| `@plingjs/vue2` | 复用共享 DOM 任务卡，不复制运行逻辑 |
| `@plingjs/ui` | 任务状态、按钮、错误与可访问性文案 |
| `@plingjs/surface` | 可选 tasks / playbook 与 capability 元数据；只做描述，不授予能力 |

当前 P0 已包含框架无关任务模型、任务目录与模型启动动作、共享 DOM 任务渲染、Vue 3 / React / React 16.3 / Vue 2.7 / Vanilla 示例，以及 Surface task 描述。Vue 3 的 `<AgentInline>` 会直接渲染 active guide，业务页面不再手写第二套聊天壳。

## 8. Demo 与教程计划

### 8.1 Demo

新增同一业务场景的四个框架版本，共五个公开示例：**课程工作台**。

- `course-workspace`：共享 DOM 任务卡与业务服务的基础实现；
- `course-workspace-vue3`：Vue 3 页面、`v-scope` / `v-record` 与 `AgentDock`；
- `course-workspace-react`：React 19 Hooks 页面；
- `course-workspace-react16`：真实 React 16.3 class 组件与 legacy 入口；
- `course-workspace-vue2`：Vue 2.7 渲染函数、指令与共享 DOM 任务卡；
- 通用任务：查学员会员卡、创建老师、排一节课；
- 行级任务：从课表行打开"写课程备注"，通过 `TaskBinding` 取得当前课程；
- 数据：本地 mock API，包含重名学员与冲突时间段；
- 不接真实模型密钥；公开 demo 走现有网关；
- 每个 demo 都提供 `demo.json`、真实源码、README 和 website 示例页。

React 19 示例使用独立的 Vite 入口和本地 React 19 依赖；主示例服务器在开发时把
`/demos/course-workspace-react/` 代理到它，构建时则把产物写回同一路径。这样
React 16.3 兼容示例与 React 19 示例不会共享同一份 React 运行时。

### 8.2 教程

先更新 `content/TUTORIAL-OUTLINE.md`，再写正文。候选单元：

- `C-15`：Tasks, references, and guided execution；
- `V3-25` / `R-25` / `J-15` / `V2-09`：各框架的 Guided Tasks 接入；
- `REF-15`：Task Definition / Run / Lookup API；
- 更新 `V3-14` / `R-14` / `J-08` / `V2-06`：计划、进度、人类可读文案、接管；
- 更新 `V3-08` / `R-08` / `J-05`：API-backed actions；
- 更新 `S-02` / `REF-04`：外部 Agent 的 task instructions。

每章必须包含“为什么需要 → 最小代码 → 运行验证 → 失败路径 → 常见错误”。

## 9. 验收

- `@plingjs/agent` 任务状态机单测：必填字段、顺序执行、失败停止、可选步骤、取消、监听、Agent prompt。
- `pling_start_task` / `pling_update_task`：未知字段、页面专属字段、无 active task、终态任务与推荐值边界。
- `TaskField` 值级与业务级校验：类型、边界、长度、正则、`validate` 失败时整次更新不落地。
- `pling_focus_field` / `pling_review_task` / `pling_propose_save` / `pling_cancel_task`：未声明对应 `guide.agent` 命令时返回 `ACTION_UNAVAILABLE`；保存提议不执行写入。
- Prompt 必须包含 goal / constraints / success criteria / page-only / recommended，并明确“整句话不能当字段值”。
- UI 四端行为一致：同一任务、同一字段、同一错误与结果。
- 重名、找不到、ref 失效、权限不足、跨店铺都必须有测试。
- 普通界面不显示 raw action id；调试面板保留。
- 查询动作不泄露未授权字段；写操作仍经过确认/审计。
- 文档站新增示例必须通过 `pnpm check`、`pnpm tutorial:check`、`pnpm typecheck`、`pnpm test`；
  发布包改动再跑 `pnpm release:check` 与 `pnpm pack:check`。

## 10. 实施顺序

1. 完成 `@plingjs/agent` 任务模型、状态机、binding、lookup 与单测。
2. 在 Vanilla 完成共享 DOM 任务渲染、lookup 选择、进度与失败展示。
3. 用“课程工作台”验证 lookup、绑定、步骤进度和结果摘要。
4. 补齐 React / React 16.3 / Vue 3 / Vue 2.7 / Vanilla 五端示例。
5. 接入 API-backed 读写、read-after-write、失败/重试/确认与 lookup 动作。
6. 更新教程、API 索引、示例页、Surface 描述与发布检查。

当前限制：

- 任务结果目前以最终快照与步骤 `result` 为主，还没有跨任务复用的结果链或依赖图。
- `TaskBinding` P0 只定义当前记录；多记录、列表范围和批量绑定仍需独立契约。
- Surface task 只是外部 Agent 的说明书，执行仍必须逐项调用已暴露的 capability。
