# 人工接力 API（`handoff`）

## `v-tool` 字段

```ts
handoff?: boolean | string | {
  reason?: string;
  steps?: readonly (string | HandoffStep)[];
  expect?: Expectation;
  timeout?: number;
};
```

| 取值 / 字段 | 类型 | 说明 |
| --- | --- | --- |
| `true` | `boolean` | 用 `desc` 作为 `reason` |
| `string` | `string` | 直接作为 `reason` |
| `reason` | `string` | 面板上原样显示；省略时用 `desc`，再省略用内置文案 |
| `steps` | `readonly (string \| HandoffStep)[]` | 分步指引（S17）；字符串会归一化成 `{ text }` |
| `expect` | `Expectation` | 用户点「我已完成」后的验收判据 |
| `timeout` | `number` | 等待上限（ms），默认 `DEFAULT_HANDOFF_TIMEOUT` |

```ts
interface HandoffStep {
  text: string;
  /** `v-guide-target` 的 id，或一个已注册动作的 id；省略时高亮发起接力的动作 */
  highlight?: string;
}
```

`Expectation`：

```ts
interface Expectation {
  desc?: string;
  check: () => boolean | Promise<boolean>;
  timeout?: number;   // 默认 DEFAULT_WAIT_TIMEOUT = 2000
}
```

执行语义：

- `handoff` 存在时**不执行** `run`；
- 不叠加 confirmation（`confirm` 会被忽略并告警）；
- 与 `steps` 同时写时，整个流程交给用户，内部步骤不执行（告警）；
- `handoff.steps`（人工指引）与 `v-tool.steps`（复合动作）不是一回事；
- 用户完成后用 `handoff.expect`（其次 `expect`）验收。

## `@plingjs/core`

```ts
interface HandoffSpec {
  reason: string;
  steps?: readonly HandoffStep[];
  expect?: Expectation;
  timeout?: number;
}

interface HandoffStep {
  text: string;
  highlight?: string;
}

type HandoffDecision = 'done' | 'cancelled' | 'timeout';

interface HandoffRequest {
  id: string;
  description: string;
  reason: string;
  args: Record<string, unknown>;
  kind: Kind;
  timeout: number;
  steps?: readonly HandoffStep[];
  onStep?(index: number): void;
}

type HandoffGate = (request: HandoffRequest) => Promise<HandoffDecision>;

const DEFAULT_HANDOFF_TIMEOUT: 300_000;
```

`createExecutor({ handoff })` 接收一个 `HandoffGate`。不传时，声明了 `handoff`
的动作直接返回 `HANDOFF_FAILED`（fail-closed）。

有 `steps` 时，执行器会先给第一项的目标报 `waiting`；适配器通过 `onStep(index)`
切步时，旧目标 `idle`、新目标 `waiting`；结束时全部 `idle`。目标先查
`registry.declareGuideTarget()` 登记的视觉目标，再回退到同 id 的动作。

### 指引目标（适配器作者）

```ts
interface GuideTarget {
  presence(state: 'acting' | 'waiting' | 'idle'): void;
}

registry.declareGuideTarget(id, target): () => void;
registry.markGuideTarget(id, state): boolean;
```

`declareGuideTarget` 重复 id 抛 `DUPLICATE_GUIDE_TARGET`；`markGuideTarget` 返回 `false`
表示没有登记这个目标。`GuideTarget` 只负责视觉高亮，不是动作、不进快照。

配置适配器级 `namespace` 后，`v-guide-target`、`declareGuideTarget()` 与
`markGuideTarget()` 都使用完整 id（`focus` → `vue/focus`）。`handoff.steps[].highlight`
会在绑定时一起固化：本地 `focus` 落成 `vue/focus`，已经带 `/` 的跨岛目标原样保留。

## `@plingjs/agent`

### `createHandoffQueue(options?)`

| 选项 | 说明 |
| --- | --- |
| `timeoutMs` | 默认等待上限；请求自带 `timeout` 时以请求为准 |
| `onTimeout(request)` | 超时回调 |
| `now` / `setTimer` / `clearTimer` | 测试注入点 |

| 成员 | 说明 |
| --- | --- |
| `channel` | `HandoffGate`，交给执行器 |
| `current()` | `PendingHandoff \| null` |
| `reply(done: boolean)` | 完成 / 取消；返回是否消费掉当前请求 |
| `nextStep()` | 切换到下一步；已在最后一步或没有 `steps` 时返回 `false` |
| `previousStep()` | 切换到上一步；已在第一步或没有 `steps` 时返回 `false` |
| `moveStep(delta)` | 按步数移动，内部夹到 `[0, total - 1]`；没有移动返回 `false` |
| `clear()` | 按取消收尾 |
| `onChange(fn)` | 订阅变化，返回取消订阅函数 |

```ts
interface PendingHandoff {
  request: HandoffRequest;
  createdAt: number;
  /** 当前显示第几步（0 起）；没有 steps 时恒为 0 */
  step: number;
}
```

`nextStep` / `previousStep` / `moveStep` 只改变讲解位置并触发 `request.onStep(index)`，
不会完成接力。最终仍需 `reply(true)`，再由 `handoff.expect` 验收。

### `createAgentRuntime(options?)`

| 选项 | 说明 |
| --- | --- |
| `handoffTimeoutMs` | 内置队列的默认等待上限，默认 5 分钟 |
| `handoff` | 自带 `HandoffGate`（传了就不使用内置队列） |
| `onHandoff(pending)` | 待接管状态变化 |

返回值新增：

| 字段 | 说明 |
| --- | --- |
| `runtime.handoffs` | `HandoffQueue` |

### `createAgentLoop({ handoff })`

接收 `HandoffGate`。循环会在调用前后发出 `SessionEvent`：

```ts
type SessionEvent =
  | { type: 'handoff'; id: string; tool: string;
      status: 'requested' | 'completed' | 'cancelled' | 'timeout';
      reason: string };
```

### `AgentSession.handoff(request)`

程序化发起一次接力，返回 `HandoffDecision`。需要循环配置了 `handoff` 通道。

## 错误码

| 码 | 含义 |
| --- | --- |
| `HANDOFF_FAILED` | 没有接力通道；或用户标记完成但 `expect` 不成立 |
| `HANDOFF_CANCELLED` | 用户取消 |
| `HANDOFF_TIMEOUT` | 等待超时 |
