# 多页连续性参考

## `createPling({ agent: { continuity } })`

```ts
type ContinuitySetting = false | "tab" | ContinuityOptions;

interface ContinuityOptions {
  key?: string;
  ttlMs?: number;
  maxMessages?: number;
  maxEvents?: number;
  maxChars?: number;
  store?: ContinuityStore;
  now?: () => number;
  resume?: "ask" | "auto" | "off";
  returnOnDone?: ContinuityReturnSetting;
}
```

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `continuity` | `false \| "tab" \| ContinuityOptions` | `false` | 不传 = 关闭 |
| `key` | `string` | `"pling:continuity"` | 同一次 MPA 的所有页面必须一致；同一标签页只让一个会话写它 |
| `ttlMs` | `number` | 2 小时 | 超过后不再恢复 |
| `maxMessages` | `number` | `20` | 最近完整消息条数 |
| `maxEvents` | `number` | `60` | 最近事件条数 |
| `maxChars` | `number` | `4000` | 单条字符串 / 参数上限 |
| `store` | `ContinuityStore` | 同标签页 `sessionStorage` | 自定义同步存储 |
| `now` | `() => number` | `Date.now` | 测试时钟 |
| `resume` | `"ask" \| "auto" \| "off"` | `"ask"` | 恢复入口策略；详见下表 |
| `returnOnDone` | `ContinuityReturnSetting` | `false` | 恢复中的任务完成后返回开始页 / 指定同源地址 |

`"tab"` 等价于 `{}`（默认 `sessionStorage` + 默认上限）。

### 恢复策略

| 值 | 表现 |
| --- | --- |
| `"ask"` | 浮窗显示「继续上次任务」，用户点击后才发送受控继续消息 |
| `"auto"` | 就绪后自动发送一次受控继续消息；危险动作仍走确认闸门 |
| `"off"` | 只恢复上下文，不显示恢复入口、不自动发送；由自定义 UI 接管 |

自动续跑不会绕过循环：模型仍需观察新页面、重新选择动作，确认、可用性、最大轮数等约束都保留。

### 完成后的返回策略

```ts
type ContinuityReturnSetting = false | true | string | ContinuityReturnOptions;

interface ContinuityReturnOptions {
  to?: string;
  delayMs?: number; // 默认 500，限制在 0–5000
}

interface ContinuityReturnTarget {
  href: string;
  delayMs: number;
}
```

| 值 | 行为 |
| --- | --- |
| `false` / 不传 | 不自动返回（默认） |
| `true` | 返回任务开始页 `startPage` |
| `string` | 返回这个同源地址 |
| `object` | 自定义同源地址与延迟 |

只有从检查点恢复的 active 任务产生 `final` 后才会返回；失败、取消、无 `final` 的轮数耗尽都不返回。
每次 document / 会话最多返回一次。恢复页上新起的任务不会触发旧任务的返回。

内置浮窗在导航前再次调用 `sameOriginUrl()`；跨源、`javascript:` 和空地址一律拒绝。默认使用
`location.replace()`，避免形成历史回退环。测试或自定义宿主可覆盖：

```ts
pling.dock({ navigate: (href) => router.replace(href) });
// Vue:    <AgentDock :navigate="navigate" />
// React:  <AgentDock navigate={navigate} />
```

## `ContinuityStore`

```ts
interface ContinuityStore {
  load(): ContinuitySnapshot | null;
  save(snapshot: ContinuitySnapshot): void;
  clear(): void;
}
```

必须是同步的。保存失败应由 store 自己吞掉（连续性失败不能拖垮业务）。

## `ContinuitySnapshot`

```ts
interface ContinuitySnapshot {
  version: 1;
  updatedAt: number;
  status: "active" | "done";
  goal?: string;
  page?: PageView;
  startPage?: PageView;
  summary: string;
  messages: LlmMessage[];
  events: SessionEvent[];
}
```

它不是公开的稳定格式：跨版本读取会按 `version` 拒绝。要长期保存任务状态，请使用业务自己的模型。

## `runtime.continuity`

```ts
interface ContinuityController {
  readonly enabled: boolean;
  readonly restored: boolean;
  readonly checkpoint: ContinuityCheckpoint | null;
  readonly resume: "ask" | "auto" | "off";
  claimReturn(): ContinuityReturnTarget | null;
  claimAutoResume(): boolean;
  save(): void;
  clear(): void;
}

interface ContinuityCheckpoint {
  goal?: string;
  page?: PageView;
  startPage?: PageView;
  updatedAt: number;
  status: "active" | "done";
  interrupted: boolean;
}
```

| 成员 | 说明 |
| --- | --- |
| `enabled` | 是否配置了 continuity |
| `restored` | 本次 document 是否从检查点恢复 |
| `checkpoint` | 恢复出的只读摘要；未恢复时为 `null` |
| `resume` | 当前入口策略；未配置 continuity 时为 `"off"` |
| `claimReturn()` | 恢复中的任务已产生 `final` 时，返回一次 `{ href, delayMs }`；否则 `null` |
| `claimAutoResume()` | 仅当 `resume: "auto"`、存在 active 检查点且尚未消费时返回一次 `true`；用于防止同一入口重渲染 / 重复调用导致重复发送 |
| `checkpoint.interrupted` | 上次事件停在 `tool_call` 或 `handoff(requested)` |
| `save()` | 立即写一次检查点；一般由会话自动调用 |
| `clear()` | 清空存储与内存状态 |

## 浮窗行为

内置 `dock()` / `<AgentDock>` 在 `restored && checkpoint.status === "active"` 且 `resume` 不为 `"off"`
时提供恢复入口：

- 「继续上次任务」：发送一条受控用户消息，不直接执行动作；
- 「忽略」：调用 `session.reset()`（清空检查点）。

面板关闭时，启动器文案变为「继续上次任务」。

`resume: "auto"` 时，一个入口只自动消费一次；自定义 UI 应先调用
`runtime.continuity.claimAutoResume()`，返回 `true` 才发送继续消息。自动续跑不改变确认闸门。

配置了 `returnOnDone` 时，浮窗会在 `final` 后调用 `claimReturn()`，同源校验通过后延迟导航。
自定义 UI 可以复用同一个方法；不要自己监听 `final` 后无条件跳转。

## 边界

- 同标签页、同 origin；`sessionStorage` 天然隔离新标签页。
- `system` 不保存；恢复后按新页面快照重建。
- 审批队列、人工接力队列、DOM 引用、敏感真值不进入检查点。
- `auto` 只在当前 document 的入口消费一次；若页面再次整页导航，新 document 会重新判断检查点。
- `returnOnDone` 只对恢复中的 active 任务生效；开始页由首次 `send()` 记录，旧检查点回退到 `page`。
- 返回只消费一次，且只允许同源；失败、取消、没有 `final` 的轮数耗尽不会返回。
- 截断的 tool call 会补一条「结果未知」的 `role=tool`，保持模型消息配对合法。
- 旧 document 的敏感代号无法在新 document 解析，执行时 fail-closed。
