# 给页面 agent 写评测

页面 agent 最常见的两种假成功：

- 动作都调用了，但业务数据 / 路由没有变；
- 一路报错、反复试动作，最后碰巧说对了答案。

所以评测要同时检查**过程**和**结果**。`@plingjs/agent` 的 `runEvaluation()` 把这件事收成一个循环：
逐条 reset、执行任务、断言动作与回答、再读真实业务状态。

## 快速上手

```ts
import { runEvaluation, formatReport, type EvalCase } from "@plingjs/agent";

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

const report = await runEvaluation({
  run: (input) => session.send(input),
  hooks: session.loop.hooks,
  events: () => session.events(),
  cases,
  measure: () => ({ turns: session.loop.turnsUsed }),
  reset: async () => {
    session.reset();
    resetOrders();
    await router.push("/orders");
  },
});

console.log(formatReport(report));
```

## 五类断言

| 字段 | 检查什么 | 建议 |
| --- | --- | --- |
| `expectIncludes` | 最终回答里的事实 | 只放稳定、必要的事实，不要拿它代替结果检查 |
| `expectTools` | 是否调用了关键动作 | 用页面原始 id，例如 `open@order:SO-1002` |
| `expectNotTools` | 是否误用了动作 | 用来守“只读任务不要写”“危险动作不要被顺手调用” |
| `maxToolErrors` | 是否靠试错撞答案 | 正常任务写 `0`；未知动作、拦截、执行失败都计入 |
| `verify` | 业务数据 / 路由是否真的到位 | 每条写操作都建议写；返回 `false` 或抛错都会失败 |

动作调用正确不等于业务成功。`verify` 读的是页面背后的真实状态，是评测里最不能省的一项。

## 用例隔离

`reset()` 在每条用例开始前执行，可以返回 Promise。它应清理：

- agent 历史与轮数（`loop.reset()`）；
- 会话事件；
- 业务数据、路由、筛选与选中状态。

用例之间共享历史会让下一条结果依赖上一条，报告就不可比较。

## 脚本模型与真模型

评测 API 不关心模型来自哪里。CI 可以用 `createReplayLlm()` 保证确定性、不联网、不花钱；
把同一个 `Llm` 换成 `createOpenAiLlm()`，同一组 cases 就变成真模型评测。

真模型评测建议固定模型与采样参数，并把成本 / 轮数一起看。一次运行只能说明这一组任务的结果，
不能当成整体能力结论。

## 失败报告

每条失败结果都有 `failures`，例如：

```text
❌ 发货并返回列表  [open@order:SO-1002 → set_status@shipped]
   · 没有调用：back_to_orders（实际：open@order:SO-1002 → set_status@shipped）
```

`formatReport()` 会把原因列在对应任务下，先看第一条失败通常就能定位提示词、动作声明或业务状态的问题。

完整案例见 `cases/033-vue-agent-eval`，API 全表见[评测参考](/reference/evaluation)。
