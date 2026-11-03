# React API

包：`@plingjs/react`。当前覆盖元素动作、函数级工具、记录、区域语义、只读状态视图、可见性 / 遮挡裁剪、动作存在感、人工接力、问答入口与 L1 自动派生。

## `createPling(options?)`

```ts
const pling = createPling({
  onWarn: console.warn,
  agent: { config: { defaultApproval: "kind" } },
});
```

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `shared` | `PlingPage` | — | 混合框架页面的共享运行时；传入后不能再传 `registry` / `scopes` |
| `namespace` | `string` | — | 动作 / 记录 / 区域 / 状态 key / 反馈 id / 指引目标的统一前缀；`draft` → `vue/draft`、`item-1` → `vue/item-1` |
| `registry` | `Registry` | 新建 | 复用已有注册表 |
| `ui` | `PlingUiOptions` | `{ locale: "en-US", theme: "light" }` | 共享语言 / 主题 / message 覆盖 / class hook |
| `onWarn` | `(message: string) => void` | `console.warn` | 开发期告警 |
| `agent.config` | `AgentConfigOverrides` | Vite `VITE_AGENT_*` | 目前使用 `defaultApproval` |
| `scopes` | `ScopeControllerOptions` | 浏览器几何判定 | 可见性 / 遮挡判定的注入点，测试或自定义环境用 |
| `presence` | `boolean \| PresenceOptions` | `true`（ring） | 动作存在感；`false` 关闭，对象可换画法 / 最短显示时间 / 自定义 render |
| `revealSensitive` | `boolean` | `true` | 聊天里把 `p:` 前缀的敏感值代号还原成真值 |
| `derive` | `boolean \| DeriveOptions` | `false` | L1 自动派生；`true` 用默认规则，对象可指定 `root` / `selector` / `danger` / `skip` / `observe` |

返回 `PlingElement`：`{ ui, registry, scopes, presence, derived, setActiveScopes, destroy, warn, agent?, revealSensitive }`。

也支持 `createPling(registry, options?)`。

### 混合框架页面

同一页面里还有 Vue 或原生 JS 岛时，用 `createPlingPage()` 建一份共享运行时，再让各适配器传
`shared`：

```ts
import { createPling, createPlingPage } from "@plingjs/react";

const page = createPlingPage();
const pling = createPling({ shared: page });
```

共享后，React 的 `usePlingTool` / `usePlingRecord` / `usePlingScope` 与其它适配器写进同一个
registry；完整动作 id 必须整页唯一，或者给适配器配 `namespace` 自动加前缀。适配器销毁不会
销毁页面级 scopes，最后一个 `page.destroy()` 由宿主统一调用。完整说明见
[混合框架页面](/guide/mixed-framework)。

## `<PlingProvider pling>`

把实例放进 React context。`usePling()` / `usePlingTool()` / `useAgentTool()` 必须在它内部调用。

## `usePling()`

返回当前 `PlingElement`；没有 Provider 时抛错。

## `usePlingUi()`

订阅 `@plingjs/ui` 的共享 UI 快照。`pling.ui.setLocale()` / `setTheme()` 后组件原地更新，
不需要重挂载；业务通常只把它用于自定义外壳。

```tsx
const ui = usePlingUi();
ui.locale;        // "en-US"
ui.resolvedTheme; // "light" | "dark"
```

内置 `<AgentDock>` / `<AgentChat>` 已经自动订阅。

## `usePlingTool(options)`

返回 `RefCallback<T>`。

### 声明字段

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `desc` | `string` | 是 | 给模型的语义说明 |
| `id` | `string` | 否 | 稳定动作 id；省略时按 hook 实例生成 |
| `scope` | `string` | 否 | 显式作用域；portal / 弹窗挂到 body 时用它，省略则继承最近 `data-pling-scope` |
| `kind` | `"read" \| "write" \| "danger"` | 否 | 风险等级，fail-closed |
| `confirm` | `boolean \| "always"` | 否 | 确认策略覆盖 |
| `action` | `"click" \| "fill" \| "select" \| "press" \| "hover"` | 否 | 原语覆盖 |
| `key` | `string` | 否 | `press` 默认 Enter |
| `fidelity` | `"high" \| "auto" \| "low"` | 否 | 覆盖保真度 |
| `target` | `string` | 否 | 元素内部 CSS 选择器 |
| `autoTarget` | `boolean` | 否 | 默认开启 |
| `available` | `() => boolean \| string \| undefined` | 否 | 业务前置条件及原因 |
| `params` | `ParamDeclaration` | 否 | 参数 schema / 小写法 |
| `run` | `(value \| args) => void \| Promise<void>` | 否 | 注入实现；省略时走 DOM 原语 |
| `expect` | `Expectation` | 否 | 动作后的成功判据 |
| `handoff` | `boolean \| string \| { reason?, expect?, steps?, timeout? }` | 否 | 人工接力；有它时 `run` 不执行、`confirm` 不再单独询问 |

### 生命周期

- ref 拿到元素时绑定；
- 声明形状改变时重注册；
- ref 变空或组件卸载时解绑；
- `run` / `available` 读取最新一次 render 的闭包。

## `useAgentTool(options)`

注册 `primitive: "call"` 的动作，随组件卸载注销。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 稳定 id |
| `desc` | `string` | 是 | 语义说明 |
| `kind` / `confirm` | 同元素动作 | 否 | 风险与确认 |
| `params` | `ParamDeclaration` | 否 | 参数声明 |
| `available` | `() => boolean \| string` | 否 | 业务前置条件 |
| `expect` | `Expectation` | 否 | 成功判据 |
| `run` | `(args) => unknown` | 是 | 业务实现 |

## `usePlingRecord(value)`

把一行声明成记录，返回 `RefCallback<T>`。`value` 可以是整行数据，也可以是
`{ data, id?, label?, fields? }`；归一化由 `@plingjs/core` 完成，与 Vue 的 `v-record` 同义。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `data` | `Record<string, unknown>` | 整行数据（简单写法可直接传对象本身） |
| `id` | `string \| number` | 主键；省略时取 `data.id`，其次 `data.key` |
| `label` | `string` | 面向模型的一句说明 |
| `fields` | `Record<string, unknown>` | 只暴露这些字段；省略时暴露除主键外的所有字段 |

- 字段在快照组装时实时读取；
- 元素同时会写 `data-pling-record`，供 DOM 顺序排序与调试；
- 卸载时自动注销；没有主键会在开发期告警，不会拖垮页面。

## `pling.derived()`

只在 `createPling({ derive: ... })` 时返回控制器，否则是 `null`。

```ts
const pling = usePling();
pling.derived()?.ids();    // 当前派生动作 id，按 DOM 顺序
pling.derived()?.sync();   // 全量重扫（幂等）
pling.derived()?.stop();   // 停掉监听并注销全部派生动作
```

React 默认扫描 `document.body`；多挂件页面建议传
`derive: { root: document.querySelector("#root")! }`。派生规则与 Vue 完全一致：
原生按钮候选、文案推 id、`usePlingRecord` 行身份、危险词表、显式声明优先、
`data-pling-ignore` / `data-pling-ui` 排除。

## `usePlingScope(options)`

声明一块页面区域，返回 `RefCallback<T>`。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 稳定区域 id，同时写入 `data-pling-scope` |
| `label` | `string` | 否 | 面向模型的区域名 |
| `description` | `string` | 否 | 这块区域是干什么的 |
| `role` | `RegionRole` | 否 | `header` / `main` / `dialog` / `toolbar` / `list` 等 |
| `parent` | `string` | 否 | 显式父区域；省略时从最近祖先 scope 推断 |

区域与 Vue 的 `v-scope` 共用 `@plingjs/dom` 的控制器：

- 容器进入视口后自动活跃；容器内滚出可视区的动作被裁剪；
- 自动生成 `pling_reveal_<id>` / `pling_scroll_<id>` 探索动作；
- 被弹窗 / 遮罩盖住时动作不可用并给出原因；`data-pling-ui` 的框架浮窗不算遮罩；
- 子元素动作与记录自动继承最近作用域。

无布局环境或测试可传 `createPling({ scopes: { observer: null, visibility: "geometry", hitTest } })`；
布局变化观察不到时调 `pling.scopes.refresh()`。

## `usePlingState(key, source, options?)`

把一组状态登记给 agent，随组件卸载注销。

```tsx
usePlingState("todo", () => ({
  filter,
  total: todos.length,
  remaining: todos.filter((todo) => !todo.done).length,
}), { description: "待办当前的筛选与计数" });
```

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `key` | `string` | 是 | 状态组名；同 key 重复登记会抛错 |
| `source` | `unknown \| () => unknown` | 是 | 当前值，或每次快照重新求值的读取函数（推荐） |
| `options` | `{ description?: string } \| string` | 否 | 面向模型的说明 |

- 每次快照都会重新读取，不需要在状态变化时重新注册；
- 值会经过 `sanitizeState` 有界序列化；
- **只读**：写入请声明成 `usePlingTool` / `useAgentTool` 动作；
- 返回注销函数。

不要暴露整个 store。只挑 agent 需要用来判断 / 回答的字段，取好名字并写说明。

## `exposePlingState(pling, key, source, options?)`

组件树之外的登记入口，适合在 `main.tsx` 暴露 Redux / Zustand / 全局 store 的视图，
业务组件零改动：

```ts
const off = exposePlingState(pling, "filters", () => ({
  status: store.getState().status,
  count: store.getState().visible.length,
}), { description: "列表当前的筛选与条数" });
```

参数与 `usePlingState` 同义；返回注销函数。应用级声明通常活到页面结束。

## 动作存在感

默认开启，执行动作时在真实目标上画光圈；`handoff` 期间保持 waiting 形态。

```tsx
createPling({ presence: false });
createPling({ presence: { effect: "spotlight", minVisibleMs: 700 } });
createPling({ presence: { render: (el, state) => node } });
```

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `effect` | `"ring" \| "spotlight" \| "none"` | `"ring"` | 画法 |
| `minVisibleMs` | `number` | `700` | 最短显示时间 |
| `waiting` | `boolean` | `true` | handoff 期间是否高亮 |
| `render` | `(el, state) => HTMLElement \| null` | — | 完全自定义节点 |

高亮层不挡操作、不进快照、不算遮挡；框架浮窗始终在它上面。

## `<AgentDock>`

悬浮问答入口。放在 `<PlingProvider>` 内，默认使用 Provider 的 registry 与应用级 `agent` 接线。

| Prop | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `title` | `string` | 框架文案（默认英文 `Page assistant`） | 聊天标题 |
| `placeholder` | `string` | 框架文案（随 `ui.locale`） | 输入框提示 |
| `emptyHint` | `string` | 框架文案（随 `ui.locale`） | 没有消息时的说明 |
| `quick` | `readonly string[]` | `[]` | 推荐指令，点一下等于发送 |
| `defaultOpen` | `boolean` | `false` | 初始是否展开 |
| `config` | `AgentConfigOverrides` | `.env.local` | 覆盖模型配置 |
| `llm` | `Llm` | 内置 OpenAI 兼容实现 | 注入模型（测试 / 薄 Node 层） |
| `hooks` | `HookRegistry` | 应用级 | 工具生命周期钩子 |
| `gate` | `() => boolean` | 应用级 | 确认通道开关 |
| `registry` | `Registry` | Provider | 覆盖注册表 |
| `onSessionEvent` | `(event) => void` | — | 外接会话事件（审计 / 日志） |
| `onOpenChange` | `(open) => void` | — | 展开 / 收起回调 |

内置两个页签：「对话」与「最近操作」。最近操作来自 `toActivityRows(events)`，
参数、结果、拦截原因都在同一行；业务自己的审计仍应接 `onSessionEvent`。

## `<AgentChat>`

纯展示聊天组件，用于完全自定义外壳。事件流、发送、确认回复都由外部接线。

| Prop | 类型 | 说明 |
| --- | --- | --- |
| `events` | `readonly SessionEvent[]` | 会话事件 |
| `running` | `boolean` | 是否正在跑 |
| `pending` / `pendingHandoff` | `PendingApproval` / `PendingHandoff` | 确认与人工接力 |
| `tools` | `boolean` | 是否把动作流水画进对话，默认 `false` |
| `reveal` | `(text) => string` | 展示层敏感值还原 |
| `actions` / `footer` | `ReactNode` | 工具条与底部插槽 |
| `onSend` / `onReply` / `onHandoff` / `onHandoffStep` / `onStop` | 回调 | 交互出口 |

## 当前未提供

`AgentPanel`。后续能力会用统一契约补齐，并纳入 React / Vue 一致性测试。
