# 内联会话与任务入口

## `v-task`

人使用的任务入口。不会注册成 agent action。

```ts
type TaskValue =
  | string
  | {
      prompt: string;
      surface?: string;
      disabled?: boolean;
    };
```

```vue
<button v-task="'Summarize the queue'">Summarize</button>
<button v-task="{ prompt: 'Triage risk', disabled: busy }">Triage</button>
```

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `prompt` | `string` | 必填 | 非空自然语言任务 |
| `surface` | `string` | 最近挂载的 surface | 指定路由目标 |
| `disabled` | `boolean` | `false` | 保留按钮但忽略点击 |

## `pling.ask(prompt, options?)`

```ts
ask(prompt: string, options?: PlingAskOptions): Promise<void>
```

```ts
interface PlingAskOptions {
  surface?: string;
  source?: Element;
}
```

`source` 是触发任务的元素，供自定义 surface 与诊断使用。内置 surface 不要求传。

### 错误

| code | 场景 |
| --- | --- |
| `PLING_TASK_EMPTY` | prompt 为空 |
| `PLING_TASK_SURFACE_MISSING` | 页面没有挂载会话 |
| `PLING_TASK_SURFACE_UNKNOWN` | 指定了不存在的 surface id |

## `<AgentInline>`

布局无关的完整会话组件。

### Props

与 `<AgentDock>` 相同的会话 props：

| prop | 类型 | 说明 |
| --- | --- | --- |
| `title` | `string` | 会话标题 |
| `placeholder` | `string` | 输入框占位 |
| `emptyHint` | `string` | 空状态提示 |
| `quick` | `readonly string[]` | 推荐任务；发送后仍常驻，执行期间暂时禁用 |
| `config` | `AgentConfigOverrides` | 覆盖模型配置 |
| `llm` | `Llm` | 注入模型实现 |
| `hooks` | `HookRegistry` | 工具生命周期钩子 |
| `gate` | `() => boolean` | 确认通道开关 |
| `registry` | `Registry` | 自定义注册表 |
| `navigate` | `(href: string) => void` | 恢复任务完成后的导航实现 |

布局与路由：

| prop | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `variant` | `"inline" \| "dock"` | `"inline"` | `dock` 使用紧凑浮窗宽度 |
| `visible` | `boolean` | `true` | 外壳控制显示时使用 |
| `surfaceId` | `string` | `"inline"` | 页面任务路由 id |
| `manageSurface` | `boolean` | `true` | 是否自动注册到任务路由 |
| `collapsible` | `boolean` | `false` | 是否显示收起按钮 |

### Events

| 事件 | 参数 | 说明 |
| --- | --- | --- |
| `event` | `SessionEvent` | 会话事件流 |
| `status` | `{ running, resume }` | 执行 / 可恢复状态 |
| `collapse` | — | 用户点击收起 |

### Expose

| 成员 | 说明 |
| --- | --- |
| `runtime` | `AgentRuntime` |
| `send(prompt)` | 直接向这个会话发一句话 |
| `ask(prompt)` | `send` 的别名 |

### CSS

```css
.embedded-agent {
  --pling-inline-height: calc(100vh - 160px);
}
```

不设置时默认是 `min(640px, calc(100vh - 96px))`。主题变量继续沿用 `--pling-color-*`。

## `<AgentDock>` 布局

`<AgentDock>` 只负责定位外壳；会话、历史、确认和最近操作仍由内部 `<AgentInline>` 提供。

```vue
<AgentDock layout="sidebar" side="right" :default-open="true" />
```

| prop | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `layout` | `"dock" \| "sidebar"` | `"dock"` | `dock` 为右下角浮窗；`sidebar` 贴视口边缘 |
| `side` | `"right" \| "left"` | `"right"` | 仅 sidebar 生效 |
| `launcherPlacement` | `"bottom" \| "center"` | `"bottom"` | 仅 sidebar 生效；`bottom` 为水平右下 / 左下入口，`center` 为旧版竖排边缘标签 |
| `launcherLabel` | `string` | 本地化 `Ask Pling` | 自定义收起状态下的入口文案；展开后仍显示当前语言的 `Close assistant` |
| `defaultOpen` | `boolean` | `false` | 初始是否展开；收起不会清空历史 |

侧边栏宽度：

```css
.my-agent-sidebar {
  --pling-sidebar-width: min(440px, 100vw);
}
```

侧边栏是覆盖层，不会自动为页面留出宽度。需要业务网格真实让出一列时使用 `<AgentInline>`。
宽度不超过 `720px` 时，sidebar 自动退化为右下 / 左下浮层。

```vue
<AgentDock
  layout="sidebar"
  side="right"
  launcher-placement="bottom"
  launcher-label="Ask the copilot"
/>
```

`launcherPlacement="center"` 保留旧的视口中线竖排入口，方便已有品牌布局继续使用；新页面建议保持默认的
`bottom`，文字不需要旋转，也不受语言长度影响。需要完整替换所有框架文案时，仍然使用
`createPling({ ui: { messages } })`。

## 设计约束

- 一个页面默认只挂载一个共享会话。
- 任务入口不是工具，不进入 `registry.snapshot()`。
- `v-task` 不能替代业务 `@click`；需要本地执行的操作用普通事件或 `v-tool`。
- 同一会话正在运行时，新的 `pling.ask()` 默认被忽略；不要并发启动第二个循环。
