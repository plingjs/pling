# 评测参考（`@plingjs/agent`）

## `runEvaluation(options)`

```ts
function runEvaluation(options: EvaluateOptions): Promise<EvalReport>;
```

逐条执行用例，收集动作与工具错误，检查回答、过程和业务结果，最后卸载评测钩子。
单条用例抛出的异常只会让该条失败，报告仍会返回。

## `EvaluateOptions`

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `run` | `(input: string) => Promise<string>` | 是 | 执行一条任务并返回最终回答 |
| `hooks` | `HookRegistry` | 是 | 采集动作调用；通常传 `session.loop.hooks` |
| `cases` | `readonly EvalCase[]` | 是 | 用例列表 |
| `reset` | `() => void \| Promise<void>` | 否 | 每条用例开始前执行，用于隔离历史与业务状态 |
| `measure` | `() => EvalMetrics` | 否 | 每条用例结束后读取轮数 / 调用数等 |
| `events` | `() => readonly SessionEvent[]` | 否 | 从事件流统计工具错误；能看到未知动作与被拦截 |

没有 `events` 时，工具错误退回 `PostToolUse` 钩子统计。未知动作不会经过执行器钩子，
所以接了会话事件更完整。

## `EvalCase`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `name` | `string` | 报告里的名称，省略时用 `input` |
| `input` | `string` | 发给 agent 的用户指令 |
| `expectIncludes` | `readonly string[]` | 最终回答必须包含的字符串 |
| `expectTools` | `readonly string[]` | 必须调用到的页面动作原始 id |
| `expectNotTools` | `readonly string[]` | 绝不能调用到的页面动作原始 id |
| `maxToolErrors` | `number` | 最多允许的工具错误数；省略 = 不限制 |
| `verify` | `() => boolean \| Promise<boolean>` | 业务状态 / 路由 / store 的结果检查 |

## `EvalMetrics`

```ts
interface EvalMetrics {
  turns?: number;
  [key: string]: number | undefined;
}
```

按需透传。本仓库案例使用 `{ turns: loop.turnsUsed }`，用于比较提示词改动前后的轮数。

## `EvalCaseResult`

```ts
interface EvalCaseResult {
  name: string;
  passed: boolean;
  answer: string;
  toolsUsed: string[];
  toolErrors: number;
  durationMs: number;
  failures: string[];
  metrics?: EvalMetrics;
  error?: string;
}
```

- `toolsUsed` 去重后按首次调用顺序排列；
- `toolErrors` 是这条用例产生的工具错误数；
- `failures` 是所有人话版失败原因；通过时为空；
- `error` 只在 `run()` 本身抛错时出现。

## `EvalReport`

```ts
interface EvalReport {
  results: EvalCaseResult[];
  passed: number;
  failed: number;
  total: number;
  passRate: number;
  durationMs: number;
}
```

`passRate` 保留两位小数（例如 `0.75`）。

## `formatReport(report)`

```ts
function formatReport(report: EvalReport): string;
```

输出每条用例的通过状态、动作流水、可选 metrics、耗时与失败原因，最后一行是总通过数与总耗时。

## 边界

- 评测只证明用例里写下的断言；不覆盖未写进用例的页面能力。
- `expectIncludes` 是子串匹配，不做语义判断。
- 当前不内置并行执行、多次采样统计与成本汇总；需要时在宿主侧组织多次 `runEvaluation()`。
