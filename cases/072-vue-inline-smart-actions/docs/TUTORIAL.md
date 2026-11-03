# 内联会话与多个智能动作入口

> 对应框架能力：`v-task`、`pling.ask()`、`<AgentInline>`。
> 目标：企业页面保留自己的业务布局和按钮，只额外增加少量「智能动作」入口；所有入口共用右侧同一段会话。

## 1. 这个案例解决什么

很多企业不想让 agent 只藏在右下角的浮窗里。工作台、订单台、CRM 页面本来就有明确的左右分栏，
agent 更适合直接成为其中一列。同时，页面里可能有很多业务动作希望「一键交给 agent」：

- 汇总当前队列；
- 解释某一条订单的风险；
- 对最高风险订单发起审批；
- 针对当前行继续追问。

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
pnpm --filter @plingjs/case-072-vue-inline-smart-actions dev
```

把 `.env.example` 复制为 `.env.local` 并填模型配置即可对话。测试使用脚本模型，不需要网络。

### 2.2 最小接线

应用入口仍然只有一行插件安装：

```ts
const pling = createPling({ agent: { config: { limits: { maxTurns: 100 } } } });
createApp(App).use(pling.plugin).mount("#app");
```

业务列里放一个共享会话：

```vue
<aside class="assistant-column">
  <AgentInline title="Order copilot" />
</aside>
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

### 3.3 `<AgentInline>`：参与页面布局的会话

`AgentInline` 拥有和 `<AgentDock>` 完全相同的会话能力：

- 对话 / 最近操作两个页签；
- 多轮 agent 循环；
- 危险动作确认；
- 人工接力；
- 上下文与轮数读数；
- `@event` 事件流。

区别只在布局：

- 没有 `position: fixed`；
- 没有 `z-index`；
- 没有悬浮启动按钮；
- 不自己创建遮罩层；
- 宽度由父容器决定。

Activity 文案跟随 `ui.locale`。英文模式下，框架生成的变更证据、复合动作、拦截原因和保真度
标签都是英文；开发者写在 `v-tool` 里的 `desc` 以及业务参数不会被框架改写。

本案例右侧列的 CSS 只控制高度：

```css
.embedded-agent {
  --pling-inline-height: calc(100vh - 178px);
}
```

### 3.4 `<AgentDock>` 仍然只是外壳

内部结构现在是：

```text
AgentDock
  ├─ launcher / fixed placement / z-index
  └─ AgentInline
       └─ runtime / chat / activity / approvals
```

因此：

- 默认项目继续使用 `<AgentDock />`，行为不变；
- 工作台项目直接使用 `<AgentInline />`；
- 两者不会各自复制一套会话逻辑。

### 3.5 多个入口，只有一个会话

本案例有：

- 顶部「Summarize queue」；
- 顶部「Triage risk」；
- 顶部「Approve highest risk」；
- 每行「Explain risk」；
- 每行「Ask in chat」。

它们最终都进入右侧同一个 `<AgentInline>`。第二次提问时，模型上下文里仍然有第一次的问答历史。

### 3.6 任务入口与确认闸门

「Approve highest risk」只是人的入口。模型收到这句话后，可能选择调用真正的业务动作：

```vue
<button
  v-tool="{ id: `approve@${order.id}`, kind: 'danger', confirm: true, desc: 'Approve order' }"
>
  Approve
</button>
```

确认框出现在同一个 `<AgentInline>` 里。任务入口本身不执行审批，也不绕过 `kind` / `confirm`。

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

## 5. 手工验证清单

打开 `http://localhost:5173/demo/`（端口以 dev server 输出为准）：

1. 右侧应始终显示共享助手，而不是右下角浮窗。
2. 点顶部「Summarize queue」，右侧对话出现这句话并开始执行。
3. 点某一行「Explain risk」，仍进入右侧同一段对话，历史不丢。
4. 点「Ask in chat」，效果与 `v-task` 相同，但调用的是 `pling.ask()`。
5. 点「Approve highest risk」，模型若调用审批动作，确认条应出现在右侧会话内。
6. 确认后订单状态变为 Approved，按钮禁用。

自动测试：

```bash
pnpm --filter @plingjs/case-072-vue-inline-smart-actions test
```

覆盖：任务入口不进工具清单、两个入口共享历史、任务触发危险动作时仍走共享确认闸门。

## 6. 已知限制

- 一个挂载顺序内默认路由到最近注册的 surface。正常页面应只挂载一个共享会话；需要多个明确命名时使用 `surface`。
- 同一会话正在执行时再次调用 `pling.ask()` 会被忽略。后续可以提供显式排队策略，但默认不并发跑两个循环。
- prompt 目前是完整字符串；记录、状态和上下文仍由页面自己拼进去。不要把整个 store 序列化进 prompt。
- `v-task` 只负责把任务交给 agent，不负责替业务执行本地函数。纯本地操作继续用普通 `@click` 或 `v-tool`。
