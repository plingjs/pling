# `@plingjs/vanilla`

原生 JS 适配器。复用 `@plingjs/core` / `@plingjs/dom` / `@plingjs/agent`，不包含 Vue / React。

```ts
import { createPling } from "@plingjs/vanilla";
const pling = createPling(options);
```

## `createPling(options?)`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `shared` | `PlingPage` | — | 混合框架页面的共享运行时；传入后不能再传 `registry` / `scopes` |
| `namespace` | `string` | — | 动作 / 记录 / 区域 / 状态 key / 反馈 id / 指引目标的统一前缀；`draft` → `vue/draft`、`item-1` → `vue/item-1` |
| `registry` | `Registry` | 新建 | 复用已有注册表 |
| `ui` | `PlingUiOptions` | `{ locale: "en-US", theme: "light" }` | 共享语言 / 主题 / message 覆盖 / class hook |
| `onWarn` | `(message: string) => void` | `console.warn` | 开发期告警 |
| `agent` | `AgentSetup` | 读环境变量 | 应用级模型 / 钩子 / 确认 / 接力接线；`dock()` 自动使用 |
| `revealSensitive` | `boolean` | `true` | 聊天里把 `p:` 开头的敏感值代号还原成真值 |
| `defaultApproval` | `"kind" \| "danger"` | registry 当前值 | 未写 `confirm` 时怎么问 |
| `scopes` | `ScopeControllerOptions` | 浏览器几何判定 | 可见性 / 遮挡判定的注入点 |
| `presence` | `boolean \| PresenceOptions` | `true` | 动作存在感；`false` 关闭 |
| `derive` | `boolean \| DeriveOptions` | `false` | L1 自动派生 |

返回 `VanillaPling`：

| 成员 | 说明 |
| --- | --- |
| `registry` | 当前注册表 |
| `ui` | 共享 UI 控制器：`locale` / `theme` / `t()` / `setLocale()` / `setTheme()` |
| `scopes` | 作用域 / 可见性控制器 |
| `presence` | 存在感控制器或 `null` |
| `tool(element, options)` | 声明元素动作，返回解绑函数 |
| `action(options)` | 声明函数级动作，返回解绑函数 |
| `record(element, value)` | 声明记录，返回解绑函数 |
| `scope(element, options)` | 声明区域，返回解绑函数 |
| `state(key, source, options?)` | 暴露只读状态，返回注销函数 |
| `setActiveScopes(ids)` | 手动设置活跃区域 |
| `dock(options?)` | 挂浮动问答入口，返回 `VanillaDock` |
| `derived()` | `DeriveController \| null` |
| `destroy()` | 先销毁所有 dock，再注销声明并停掉观察器 |

```ts
const pling = createPling({ ui: { locale: "zh-CN", theme: "dark" } });
pling.ui.setLocale("en-US");
pling.ui.setTheme({ mode: "light", tokens: { colorPrimary: "#2e9df7" } });
```

`pling.ui` 与 Vue / React 共用 `@plingjs/ui` 的 message catalog、locale 解析与主题 token；
默认英文。运行时切换会直接重绘已挂载的 `dock()`，不需要重建。

### 混合框架页面

`createPlingPage()` 从本包与其它适配器包导出：

```ts
import { createPling, createPlingPage } from "@plingjs/vanilla";

const page = createPlingPage();
const pling = createPling({ shared: page });
```

传 `shared` 后，registry 与 scopes 由页面统一持有；不能再传 `registry` / `scopes`。
各适配器只销毁自己的声明，页面观察器由 `page.destroy()` 最后停止。完整动作 id 必须整页唯一，
或用 `namespace` 自动加前缀。
完整说明见[混合框架页面](/guide/mixed-framework)。

## `pling.dock(options?)`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `title` | `string` | 框架文案（默认英文 `Page assistant`） | 对话标题 |
| `placeholder` | `string` | 框架文案（随 `ui.locale`） | 输入框占位 |
| `emptyHint` | `string` | 框架文案（随 `ui.locale`） | 首次打开的空状态 |
| `quick` | `readonly string[]` | `[]` | 推荐指令，点一下直接发送 |
| `defaultOpen` | `boolean` | `false` | 初次是否展开 |
| `config` | `AgentConfigOverrides` | 应用级配置 | 覆盖模型 / 限额 / 重试；`limits` 逐项合并 |
| `llm` | `Llm` | 按环境变量创建 | 注入模型（测试 / 薄 Node 层） |
| `hooks` | `HookRegistry` | 应用级 hooks | 工具生命周期钩子 |
| `gate` | `() => boolean` | `true` | 确认通道开关；动作自身仍决定是否要问 |
| `registry` | `Registry` | 当前实例 | 复用另一个注册表 |
| `onSessionEvent` | `(event) => void` | — | 会话事件（审计 / 自定义记录） |
| `onOpenChange` | `(open) => void` | — | 展开 / 收起回调 |

返回 `VanillaDock`：

| 成员 | 说明 |
| --- | --- |
| `element` | 浮窗根节点（带 `data-pling-ui`） |
| `runtime` | 底层 `AgentRuntime`（高级场景读会话 / 限额 / telemetry） |
| `open()` / `close()` / `toggle()` | 主动控制浮窗 |
| `isOpen()` | 当前是否展开 |
| `destroy()` | 取消会话、清空确认 / 接力队列并移除 DOM |

浮窗根节点带 `data-pling-ui`，L1 派生与覆盖率扫描会跳过它，不会把框架按钮收成业务动作。
切「对话 / 最近操作」时面板保持固定高度；动作流水只在最近操作显示，对话用
`toTranscriptLines(events, { tools: false })` 收口。

## `pling.tool(element, options)`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `desc` | `string` | 是 | 给模型的语义说明 |
| `id` | `string` | 否 | 稳定动作 id；省略时自动生成 |
| `scope` | `string` | 否 | 显式作用域；省略时继承最近 `data-pling-scope` |
| `kind` | `"read" \| "write" \| "danger"` | 否 | 风险等级，默认 write |
| `confirm` | `boolean \| "always"` | 否 | 确认策略覆盖 |
| `action` | `"click" \| "fill" \| "select" \| "press" \| "hover"` | 否 | 原语覆盖 |
| `key` | `string` | 否 | `press` 默认 Enter |
| `fidelity` | `"high" \| "auto" \| "low"` | 否 | 显式声明保真度 |
| `target` | `string` | 否 | 在元素内部查找目标的 CSS 选择器 |
| `autoTarget` | `boolean` | 否 | 默认开启的「自动定位内层原生元素」 |
| `available` | `() => boolean \| string \| undefined` | 否 | 业务前置条件及原因 |
| `params` | `ParamDeclaration` | 否 | 参数 schema / 小写法 |
| `run` | `(value \| args) => unknown` | 否 | 注入实现；省略时走 DOM 原语 |
| `expect` | `Expectation` | 否 | 成功判据 |
| `handoff` | `boolean \| string \| { reason?, expect?, steps?, timeout? }` | 否 | 人工接力 |

### 原语推断

| 元素 | 默认原语 |
| --- | --- |
| `select` | `select` |
| `textarea` | `type` |
| `input[type=checkbox\|radio]` | `click` |
| 其他 `input` | `type` |
| 其他元素 | `click` |

`action: "fill"` 映射到 `type`。非 click 原语注入 `run` 时，会收到 `text` / `value` / `key` 的原始值（有 `params` 时仍收到完整参数对象）。

## `pling.action(options)`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 稳定动作 id |
| `desc` | `string` | 是 | 语义说明 |
| `kind` / `confirm` | 同元素动作 | 否 | 风险与确认 |
| `params` | `ParamDeclaration` | 否 | 参数声明 |
| `available` | `() => boolean \| string` | 否 | 前置条件 |
| `expect` | `Expectation` | 否 | 成功判据 |
| `run` | `(args) => unknown` | 是 | 业务实现 |

## `pling.record(element, value)`

`value` 可以是整行数据，也可以是 `{ data, id?, label?, fields? }`。归一化由 `@plingjs/core` 完成，与 Vue 的 `v-record`、React 的 `usePlingRecord` 同义。

| 字段 | 说明 |
| --- | --- |
| `data` | 整行数据 |
| `id` | 主键；省略时取 `data.id`，其次 `data.key` |
| `label` | 面向模型的一句说明 |
| `fields` | 只暴露这些字段；省略时暴露除主键外的所有字段 |

字段实时读取；元素会写 `data-pling-record`，供 DOM 顺序排序与调试。

## `pling.scope(element, options)`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 稳定区域 id，写入 `data-pling-scope` |
| `label` | `string` | 否 | 面向模型的区域名 |
| `description` | `string` | 否 | 这块区域是干什么的 |
| `role` | `RegionRole` | 否 | `header` / `main` / `dialog` / `toolbar` … |
| `parent` | `string` | 否 | 显式父区域；省略时从祖先 scope 推断 |

区域自动生成 `pling_reveal_<id>` 与 `pling_scroll_<id>` 探索动作。

## `pling.state(key, source, options?)`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `key` | `string` | 状态视图名 |
| `source` | `unknown \| () => unknown` | 值或读取函数；每次快照重新读取 |
| `options` | `{ description?: string } \| string` | 面向模型的说明 |

状态是**只读**的；写入必须声明成动作。

## 派生与生命周期

`createPling({ derive })` 会创建派生器。原生页面通常 DOM 先存在，因此显式 `tool` / `record` / `scope`
登记或注销后都会让派生器重新对齐：显式声明优先，且不会与已派生动作撞 id。

所有声明 API 返回解绑函数。`destroy()` 会注销它们、停掉观察器、清理存在感与作用域控制器。

## 已知限制

- 动态元素需要开发者重新声明；没有组件生命周期自动管理。
- L1 只派生「点一下」，输入 / 选择 / 拖拽 / 上传需显式声明。
- 同一元素上叠多个 `tool` 的显式标记目前没有引用计数。
- 浮窗是独立原生 DOM 渲染，不支持 Vue / React 组件插槽；需要深度定制时读 `dock.runtime` 自建入口。
