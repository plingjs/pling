# 共享侧边栏与多个智能动作入口

> 对应框架能力：`v-task`、`pling.ask()`、`<AgentDock layout="sidebar">`。
> 目标：页面保留自己的业务布局和按钮；任何智能动作入口都打开同一个侧边栏、同一段会话。

## 1. 这个案例解决什么

很多企业不想让 agent 只藏在右下角的浮窗里。工作台、订单台、CRM 页面通常已经排满内容，
不一定能腾出固定一列；但它们仍希望 agent 有一个稳定、随时可用的位置。同时，页面里可能有很多
业务动作希望「一键交给 agent」：

- 汇总当前队列；
- 解释某一条订单的风险；
- 对最高风险订单发起审批；
- 针对当前行继续追问。

本案例使用贴在视口右侧的共享侧边栏。它不要求改写页面网格，默认也不遮挡业务列；收起后只留下
一个窄入口，点任何一个智能动作都会重新展开同一个会话。

如果每个按钮都创建一个聊天窗口，会出现多段历史、多个确认框、多个运行中的循环。
如果把这些按钮注册成 `v-tool`，模型又会看到一堆「点击后给模型发一句话」的工具，形成递归和工具污染。

本案例把两件事分开：

| 声明 | 面向谁 | 含义 | 是否进模型工具清单 |
| --- | --- | --- | --- |
| `v-tool` | agent | 这个元素允许 agent 操作 | 是 |
| `v-task` / `pling.ask()` | 人 | 人可以从这里把任务交给 agent | **否** |

## 2. 快速上手

### 2.1 运行

```bash
pnpm install
pnpm --filter @plingjs/case-073-vue-agent-sidebar dev
```

把 `.env.example` 复制为 `.env.local` 并填模型配置即可对话。测试使用脚本模型，不需要网络。

### 2.2 最小接线

应用入口仍然只有一行插件安装：

```ts
const pling = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });
createApp(App).use(pling.plugin).mount("#app");
```

页面根节点旁放一个共享侧边栏：

```vue
<AgentDock
  layout="sidebar"
  side="right"
  title="Order copilot"
/>
```

任何业务按钮都可以成为任务入口：

```vue
<button v-task="'Summarize the pending orders'">Summarize</button>
```

需要命令式发起时：

```ts
const pling = usePling();

function explain(order: Order): void {
  void pling.ask(`Explain the risk in order ${order.id}`);
}
```

两个入口都不需要业务 store，也不需要把业务函数改造成 `toolkit.tool(...)`。

## 3. 详细功能

### 3.1 `v-task`：人使用的智能入口

支持字符串：

```vue
<button v-task="'Triage the pending orders'">Triage</button>
```

也支持对象：

```vue
<button
  v-task="{
    prompt: `Explain order ${order.id}`,
    disabled: order.status === 'Approved',
    surface: 'inline'
  }"
>
  Explain
</button>
```

行为：

1. 点击时把 `prompt` 送到当前挂载的共享会话；
2. 不登记 action，不进入 `registry.snapshot()`；
3. 不会被自动派生当作普通按钮；
4. 不改变点击元素原来的布局或业务样式。

### 3.2 `pling.ask()`：程序化入口

```ts
await pling.ask("Review the current queue");
```

它与 `v-task` 走同一条路由，因此共享同一段历史。适合：

- 表格行里的“询问这一行”；
- 自定义组件内部的事件回调；
- 菜单、快捷键、命令面板；
- 由应用状态计算出更复杂的 prompt。

`pling.ask()` 返回 `Promise<void>`。没有挂载会话时不会静默成功，而是拒绝并给出明确错误：

```ts
try {
  await pling.ask("Do something");
} catch (error) {
  // PLING_TASK_SURFACE_MISSING
}
```

### 3.3 `layout="sidebar"`：不占页面网格的共享会话

侧边栏拥有和普通 `<AgentDock />` 完全相同的会话能力：

- 对话 / 最近操作两个页签；
- 多轮 agent 循环；
- 危险动作确认；
- 人工接力；
- 上下文与轮数读数（在「最近操作」顶部，不占对话空间）；
- `@event` 事件流。

区别只在位置：

- 贴在视口左边缘或右边缘，默认是右侧；
- 展开时占满可用高度，收起后变成边缘上的窄入口；
- 不创建遮罩，也不要求业务页面重排；
- 宽度可只通过 CSS 变量调整：`--pling-sidebar-width`；
- 屏幕宽度不超过 `720px` 时自动退化为右下 / 左下浮层，避免整屏被侧栏占满。

如果业务网格本来就愿意为 agent 留一列，继续使用 `<AgentInline>`。它没有 fixed 定位、没有
z-index、没有悬浮按钮，宽度由父容器决定。两者的 runtime 完全相同，不存在两套会话逻辑。

Activity 文案跟随 `ui.locale`。英文模式下，框架生成的变更证据、复合动作、拦截原因和保真度
标签都是英文；开发者写在 `v-tool` 里的 `desc` 以及业务参数不会被框架改写。

本案例只调了侧栏宽度：

```css
.order-sidebar {
  --pling-sidebar-width: min(440px, 100vw);
}
```

### 3.4 `<AgentDock>` 仍然只是定位外壳

内部结构现在是：

```text
AgentDock
  ├─ dock / sidebar placement / launcher / z-index
  └─ AgentInline
       └─ runtime / chat / activity / approvals
```

因此：

- 默认项目继续使用 `<AgentDock />`，仍是右下角浮窗；
- 工作台可以使用 `<AgentDock layout="sidebar" />`，页面不必留列；
- 必须参与业务网格时使用 `<AgentInline />`；
- 这些形态不会各自复制一套会话逻辑。

### 3.5 多个入口，只有一个会话

本案例有：

- 顶部「Summarize queue」；
- 顶部「Triage risk」；
- 顶部「Approve highest risk」；
- 每行「Explain risk」；
- 每行「Ask in chat」。

它们最终都进入右侧同一个侧边栏。第二次提问时，模型上下文里仍然有第一次的问答历史。

### 3.6 任务入口与确认闸门

「Approve highest risk」只是人的入口。模型收到这句话后，可能选择调用真正的业务动作：

```vue
<button
  v-tool="{ id: `approve@${order.id}`, kind: 'danger', confirm: true, desc: 'Approve order' }"
>
  Approve
</button>
```

确认框出现在同一个侧边栏里。任务入口本身不执行审批，也不绕过 `kind` / `confirm`。

## 4. API 参考

### `v-task`

```ts
type TaskValue =
  | string
  | {
      prompt: string;
      surface?: string;
      disabled?: boolean;
    };
```

| 字段 | 说明 |
| --- | --- |
| `prompt` | 必填，非空自然语言任务 |
| `surface` | 可选，路由到指定 surface id；默认最近挂载的 surface |
| `disabled` | 为 true 时保留按钮但忽略点击 |

### `pling.ask(prompt, options?)`

```ts
interface PlingAskOptions {
  surface?: string;
  source?: Element;
}
```

内置 surface id：

- `<AgentDock>` 注册为 `dock`；
- 独立 `<AgentInline>` 默认注册为 `inline`。

错误：

| code | 含义 |
| --- | --- |
| `PLING_TASK_EMPTY` | prompt 为空 |
| `PLING_TASK_SURFACE_MISSING` | 页面没有挂载会话 |
| `PLING_TASK_SURFACE_UNKNOWN` | 指定了不存在的 surface id |

### `<AgentInline>`

主要 props 与 `<AgentDock>` 相同：`title`、`placeholder`、`emptyHint`、`quick`、`config`、`llm`、`hooks`、`gate`、`registry`、`navigate`。

布局相关：

| prop | 默认值 | 说明 |
| --- | --- | --- |
| `variant` | `"inline"` | `"dock"` 使用紧凑浮窗宽度；`"inline"` 占满父容器 |
| `surfaceId` | `"inline"` | 任务路由 id |
| `manageSurface` | `true` | 是否向页面任务路由注册自己；`AgentDock` 内部传 false |

事件：`@event`、`@status`、`@collapse`。

Expose：`runtime`、`send()`、`ask()`。

### `<AgentDock>` 的布局 props

| prop | 默认值 | 说明 |
| --- | --- | --- |
| `layout` | `"dock"` | `"dock"` 为右下角浮窗；`"sidebar"` 贴在视口边缘 |
| `side` | `"right"` | 仅 `layout="sidebar"` 时生效；可选 `"left"` / `"right"` |
| `launcherPlacement` | `"bottom"` | 仅 sidebar 收起时生效；`"bottom"` 为水平右下 / 左下入口，`"center"` 为旧版竖排边缘标签 |
| `launcherLabel` | 本地化 `Ask Pling` | 自定义收起状态入口文案 |
| `defaultOpen` | `false` | 是否默认展开；收起时仍保留历史 |

侧边栏宽度用 `--pling-sidebar-width` 覆盖，默认 `min(420px, 100vw)`。

## 5. 手工验证清单

打开 `http://localhost:5173/demo/`（端口以 dev server 输出为准）：

1. 页面初始保持完整宽度，右下角只有一个水平的「Ask Pling」入口；文字不旋转，底部与页面对齐。
2. 点顶部「Summarize queue」，右侧侧边栏展开，对话出现这句话并开始执行。
3. 点某一行「Explain risk」，仍进入同一段对话，历史不丢。
4. 点「Ask in chat」，效果与 `v-task` 相同，但调用的是 `pling.ask()`。
5. 点「Approve highest risk」，模型若调用审批动作，确认条应出现在侧边栏内。
6. 确认后订单状态变为 Approved，按钮禁用。
7. 点侧边栏的「Collapse」收起，再点边缘入口展开，之前的历史仍在。
8. 把浏览器缩到 `720px` 以下，侧边栏应变成底部浮层，而不是遮住整屏。

自动测试：

```bash
pnpm --filter @plingjs/case-073-vue-agent-sidebar test
```

覆盖：任务入口不进工具清单、侧边栏被正确打开、两个入口共享历史、任务触发危险动作时仍走共享确认闸门。

## 6. 已知限制

- 一个挂载顺序内默认路由到最近注册的 surface。正常页面应只挂载一个共享会话；需要多个明确命名时使用 `surface`。
- 同一会话正在执行时再次调用 `pling.ask()` 会被忽略。后续可以提供显式排队策略，但默认不并发跑两个循环。
- prompt 目前是完整字符串；记录、状态和上下文仍由页面自己拼进去。不要把整个 store 序列化进 prompt。
- `v-task` 只负责把任务交给 agent，不负责替业务执行本地函数。纯本地操作继续用普通 `@click` 或 `v-tool`。
- 侧边栏是覆盖层，不自动挤压页面内容。需要真实占一列时用 `<AgentInline>`；不要用 body padding
  模拟 push，否则页面滚动、固定头部与响应式断点会各自维护一套偏移。
