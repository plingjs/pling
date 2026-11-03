# 流程失败后，从第 N 步继续

> 一句话：**流程做到一半失败时，不要让模型从头再来。**
> 失败回执里带 `resume`，模型用 `pling_resume_flow { runId }` 从失败那一步继续；
> 已经成功的步骤不会重做。

## 它解决什么问题

复合动作把一串界面操作收成 1 个 tool。但「一串」也意味着失败会停在中间：

> 搜索 ✓ → 打开弹窗 ✓ → 填备注 ✓ → 保存 ✗

前面的步骤已经**真的生效了**。如果模型只看到「失败」，它的第一反应通常是把整条流程再调一遍 ——
于是搜索重来、弹窗重开、备注重填；如果第 4 步是提交，还会重复提交。

`resume` 要回答的就是这一件事：**哪些已经做完、从哪里接着做。**

## 失败回执长什么样

```json
{
  "error": {
    "code": "STEP_FAILED",
    "message": "Flow set_due_date failed at step 4/5 (due_day): ……",
    "resume": {
      "runId": "run-1",
      "flowId": "set_due_date",
      "failedAt": 4,
      "total": 5,
      "from": 4,
      "remaining": ["due_day", "due_confirm"]
    }
  }
}
```

| 字段 | 含义 |
| --- | --- |
| `runId` | 这次业务操作的句柄；续跑时原样填回去 |
| `flowId` | 原流程的动作 id |
| `failedAt` | 第几步失败（从 1 开始） |
| `total` | 原流程一共几步 |
| `from` | 从第几步继续（等于 `failedAt`，失败步骤会重试） |
| `remaining` | 还没完成的步骤（动作 id；带占位符的原样展示） |

模型不需要理解这些字段，只需要照抄：

```json
{ "runId": "run-1" }
```

调用 `pling_resume_flow` 之后，框架**只执行失败那一步及之后**。回执和普通流程一样：

```json
{
  "result": {
    "ok": true,
    "flow": { "completed": 5, "total": 5, "steps": [/* 完整账本 */] },
    "changed": { "observed": true, "records": { "updated": ["…"] } }
  }
}
```

注意 `changed` 是**整次业务操作**的前后 diff（从原流程开始前到现在），不是「续跑这一段」的局部证据。

## 哪些失败可以自动续跑

默认 fail-closed：只有**确定没有副作用**的失败才给 `resume`。

| 失败发生在 | 错误码 | 给 `resume` 吗 |
| --- | --- | --- |
| 执行原语之前 | `ACTION_NOT_FOUND` / `INVALID_ARGS` / `INVALID_PARAMS` / `ACTION_UNAVAILABLE` / `PERMISSION_DENIED` | ✅ 给。重试是安全的 |
| 执行原语之后 | `EXECUTION_FAILED` / `EXPECTATION_FAILED` | ❌ 默认不给；该步写 `idempotent: true` 才给 |

为什么执行后失败要更严：框架不知道 `run` 到底改没改。
「提交订单」抛了网络错误，服务端可能已经收单；自动重试就是重复提交。
宁可让模型先观察页面、手动补做，也不要替它赌一次。

## 让某一步允许重试：`idempotent`

```ts
const setDueFlow = {
  id: "set_due_date",
  desc: "把当前工单的回款日设为指定日期（打开 → 年 → 月 → 日 → 确认）",
  params: [
    { name: "year", label: "年", values: YEARS },
    { name: "month", label: "月", values: MONTHS },
    { name: "day", label: "日", type: "number", min: 1, max: 31 },
  ],
  steps: [
    { action: "open_due_picker", desc: "打开日期选择器" },
    { action: "due_year", args: { value: "{{year}}" }, desc: "选择年份" },
    { action: "due_month", args: { value: "{{month}}" }, desc: "选择月份" },
    // 选日可能是网络请求；重复选同一个日期不会多出业务数据 → 幂等
    { action: "due_day", args: { day: "{{day}}" }, desc: "选择日", idempotent: true },
    { action: "due_confirm", desc: "确认回款日" },
  ],
};
```

判据：**重复执行一次，会不会多出一条业务数据 / 多扣一次钱 / 多发一条消息？**
不会，才标 `idempotent: true`。不确定就不标 —— 默认行为是安全的。

## 可见性：不需要手动注册

`pling_resume_flow` 是一个**跟着失败流程出现**的框架动作：

- 没有失败流程 → 它不在动作清单里（也不会多一条「不可用」的噪音）；
- 出现失败流程 → 下一轮快照自动带上它；
- 续跑成功 / 句柄过期 → 自动消失。

模型看到的仍然是「当前页面能做什么」，不需要记一个常驻的工具。

## 四个边界

1. **只续跑顶层流程。** 嵌套流程失败时，外层还有自己的剩余步骤；
   单独续跑内层会让外层「看起来成功、其实没做完」。这一版不提供，错误信息要求手动补做。
2. **只在当前页面会话内有效。** 刷新页面 / 销毁执行器后句柄消失，不要跨会话保存 `runId`。
3. **同一个流程再次失败会替换旧句柄。** 避免拿到一条已经被新操作覆盖的旧账。
4. **续跑不重问整条流程的确认。** 原流程批准过的风险等级沿用；
   只有续跑到某一步时发现它**比原批准更严**，才会当场再问一次。

## 手测

案例：`cases/025-vue-workspace-sequences`。

1. 页面里勾选「下一次选『日』故意失败（演示续跑）」；
2. 在浮窗里问「把回款日设为 2026-11-30」；
3. 第 4 步（选日）会失败，agent 应自动调用 `pling_resume_flow`，从第 4 步继续并完成；
4. 右侧控制台的「续跑句柄」一栏只在这段时间显示 `pling_resume_flow`。

## 相关

- [复合动作](/guide/flows) —— `steps` 本身怎么声明
- [期望与等待](/guide/expectations) —— `EXPECTATION_FAILED` 是什么
- 案例教程：`cases/025-vue-workspace-sequences/docs/TUTORIAL.md`
- 设计记录：`docs/PERCEPTION-01.md` §24
