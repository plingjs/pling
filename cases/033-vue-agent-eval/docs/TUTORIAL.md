# 页面 Agent 评测集

> 前置：了解 `v-tool`、`v-record`、Vue Router 与 `@plingjs/agent` 的会话循环。

## 1. 介绍

页面 agent 的失败有两种，而且长得很不一样：

1. **过程失败**：调用了错误动作、漏掉关键动作，或者一路试错才碰巧完成；
2. **结果失败**：动作都调用了，但业务数据、路由或页面状态没有真正改变。

只看最终回答无法区分这两种情况。模型完全可能说“已经改好了”，而订单状态仍然是原值。
只检查工具调用也无法确认事情做成没有。评测必须同时看过程和结果。

`runEvaluation()` 提供一组最小、可组合的断言：

| 断言 | 回答的问题 |
| --- | --- |
| `expectIncludes` | 最终回答里有没有关键事实 |
| `expectTools` | 该调用的动作有没有调用 |
| `expectNotTools` | 不该调用的动作有没有被误用 |
| `maxToolErrors` | 有没有靠一路报错撞到答案 |
| `verify` | 页面背后的真实业务状态对不对 |

案例 033 用订单列表 / 详情页把这几项串起来。脚本模型让 CI 不联网、不花钱、结果可重复；
同一组用例可以直接换真模型跑，不需要改评测逻辑。

## 2. 快速上手

### 2.1 跑自动评测

```bash
pnpm --filter @plingjs/case-033-vue-agent-eval test:eval
```

测试会跑四条任务：跨页改状态并返回、只读查看详情、改到另一个状态、只读页面数据回答。
每条任务都同时检查动作清单和业务结果。

### 2.2 定义一条用例

```ts
import type { EvalCase } from "@plingjs/agent";

const cases: EvalCase[] = [
  {
    name: "发货并返回列表",
    input: "打开 SO-1002 的详情，把状态改为已发货，然后返回订单列表。",
    expectTools: ["open@order:SO-1002", "set_status@shipped", "back_to_orders"],
    expectNotTools: ["set_status@pending"],
    maxToolErrors: 0,
    verify: () => findOrder("SO-1002")?.status === "shipped",
  },
];
```

### 2.3 执行评测

```ts
const report = await runEvaluation({
  run: (input) => loop.run(input),
  hooks: loop.hooks,
  cases,
  events: () => events,
  measure: () => ({ turns: loop.turnsUsed }),
  reset: async () => {
    loop.reset();
    events.length = 0;
    resetOrders();
    await router.push("/orders");
  },
});

console.log(formatReport(report));
```

报告长这样：

```text
✅ 跨页修改状态并返回  [open@order:SO-1002 → set_status@shipped → back_to_orders] · turns=4 · 212ms
✅ 只读查看详情  [open@order:SO-1003] · turns=2 · 98ms
通过 4/4（100%） · 640ms
```

## 3. 详细功能

### 3.1 过程与结果分开断言

`expectTools` / `expectNotTools` 使用**页面原始 id**，不是模型看到的合法化工具名。
所以评测写的是 `open@order:SO-1002`，与 `v-tool` 里的声明完全一致。

`verify` 在每条任务结束后执行，读的是业务数据、路由或 store。它返回 `false` 或抛错都会让
该用例失败，并把原因写进报告。建议每条写操作都配 `verify`：动作成功回执只证明“执行了”，
不证明“业务真的接受了”。

### 3.2 工具错误预算

`maxToolErrors` 控制一条任务最多允许几次工具错误。正常任务建议写 `0`：

```ts
{ input: "删除这条待办", maxToolErrors: 0 }
```

模型可以换一种做法，但不该通过反复猜测动作 id、反复触发不可用动作来碰答案。
错误统计来自会话事件里的 `tool_result`，因此 **未知动作、被拦截、执行失败都算**。

没有 `events` 时，评测退回 `PostToolUse` 钩子统计。钩子看不到未知动作（它从未进入执行器），
所以接 `session.events` 是更完整的方式。

### 3.3 轮数与耗时

`measure` 在每条任务后调用一次，返回值原样进入 `EvalCaseResult.metrics`。本案例读取
`loop.turnsUsed`，回答“这条任务花了几轮模型往返”。报告也记录每条和整轮耗时，便于比较提示词改动。

### 3.4 用例之间必须隔离

`reset` 在每条用例开始前执行，可以是异步函数。它至少要清理：

- agent 历史与轮数（`loop.reset()`）；
- 会话事件（本案例传的是同一个数组）；
- 业务数据与路由（回到同一个初始页面）。

不清理会让上一条任务的历史、筛选状态或选中行污染下一条，结果不可重复。

### 3.5 脚本模型与真模型共用一套语料

`SuiteCase` 只是在 `EvalCase` 上多了一个 `turns` 字段，供 `createSuiteLlm()` 回放。
`runEvaluation()` 本身不知道模型是脚本还是真模型。把 `llm` 换成 `createOpenAiLlm()`，
同一组 `cases` 就变成真模型评测。

### 3.6 失败报告要能指导下一步

每条失败结果都带 `failures: string[]`，例如：

- `没有调用：back_to_orders（实际：open@order:SO-1002 → set_status@shipped）`
- `工具错误 2 次，超过上限 0：remove@t1=ACTION_UNAVAILABLE、...`
- `业务状态不符合预期（verify 返回 false）`

`formatReport()` 会把失败原因缩进列在对应用例下面，避免只看一个总通过率却不知道改哪里。

## 4. API 参考

### `EvalCase`

```ts
interface EvalCase {
  name?: string;
  input: string;
  expectIncludes?: readonly string[];
  expectTools?: readonly string[];
  expectNotTools?: readonly string[];
  maxToolErrors?: number;
  verify?: () => boolean | Promise<boolean>;
}
```

### `EvaluateOptions`

```ts
interface EvaluateOptions {
  run: (input: string) => Promise<string>;
  hooks: HookRegistry;
  cases: readonly EvalCase[];
  reset?: () => void | Promise<void>;
  measure?: () => EvalMetrics;
  events?: () => readonly SessionEvent[];
}
```

### `EvalCaseResult`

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

### `EvalReport`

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

### `runEvaluation()` / `formatReport()`

- `runEvaluation(options)`：逐条 reset、执行、断言，最后卸载钩子并返回报告；单条任务抛错只让该条失败。
- `formatReport(report)`：把通过状态、动作流水、轮数、耗时和失败原因格式化成可读文本。

## 5. 已知限制

- 评测只检查写进用例的断言，不代表页面能力、安全性或回答质量已经全面正确。
- `expectIncludes` 是子串匹配，不理解语义；需要更复杂的回答检查时用 `verify` 或扩展断言。
- 脚本模型证明的是评测接线与页面闭环可重复，不证明真模型一定会做对。
- 真模型结果受温度、模型版本和提示词影响；比较调优前后结果时建议固定模型与采样参数。
- 当前没有并行评测、多次采样统计和成本汇总；需要时在宿主侧循环 `runEvaluation()`。
