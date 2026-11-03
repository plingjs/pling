# 函数级工具（useAgentTool）

注册一个**没有 DOM 元素**的工具：实现由开发者注入，其余能力复用执行流水线。

```ts
import { useAgentTool } from "@plingjs/vue";
```

## `useAgentTool(options)`

```ts
interface AgentToolOptions {
  id: string;
  desc: string;
  kind?: "read" | "write" | "danger";
  confirm?: boolean | "always";
  params?: readonly ToolParam[] | JsonSchema;
  available?: () => boolean | string;
  expect?: Expectation;
  run: (args: Record<string, unknown>) => unknown;
}

useAgentTool(options): void;
```

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | `string` | 是 | 稳定 id，模型调用时使用。与页面动作共享命名空间，重复会告警。 |
| `desc` | `string` | 是 | 一句话说明。模型只靠它判断工具是干什么的；空字符串会直接抛错。 |
| `kind` | `"read" \| "write" \| "danger"` | 否 | 风险等级。省略按 `write`（fail-closed）。 |
| `confirm` | `boolean \| "always"` | 否 | 覆盖确认策略：`true` 要问、`"always"` 每次都问且不记住授权、`false` 明确不问。 |
| `params` | `ToolParam[] \| JsonSchema` | 否 | 与 `v-tool` 相同的小写法 / JSON Schema。执行前校验并规整。 |
| `available` | `() => boolean \| string` | 否 | 此刻能否使用。返回字符串 = 不可用原因，原样进快照。 |
| `expect` | `Expectation` | 否 | 成功判据。`run` 之后等它成立；超时报 `EXPECTATION_FAILED`。 |
| `run` | `(args) => unknown` | 是 | 实现。拿到的是校验过、敏感代号已还原的参数。 |

## 注册与生命周期

| 调用位置 | 行为 |
| --- | --- |
| Vue 组件 `setup()` 内 | 组件卸载时自动注销（`onScopeDispose`） |
| 组件外 | 一直有效；由调用方负责收摊或随页面销毁 |

重复 `id` 会抛 `DUPLICATE_ACTION_ID`：动作 id 与 `v-tool` 共享命名空间，必须全局唯一。

## 快照中的样子

```json
{
  "id": "sync_crm",
  "primitive": "call",
  "description": "把当前全部订单同步到 CRM（不改变页面上的订单状态）",
  "kind": "write",
  "approval": "ask",
  "params": { "type": "object", "properties": {}, "required": [] },
  "fidelity": "high",
  "source": "declared"
}
```

模型自己的动作清单里，原语显示为「工具」而不是内部名 `call`：

```text
- sync_crm（工具 / write）把当前全部订单同步到 CRM（不改变页面上的订单状态）
```

- 没有元素 → 不参与视口 / 遮挡 / 滚动裁剪；只要 `available` 通过就一直在清单里。
- `fidelity` 恒为 `high`：实现是开发者写的，不存在「DOM 模拟不准」。
- 没有 `presence` 高亮（没有目标可画）。

## 返回值：`data`

`run` 的返回值（非 `undefined`）会经 `sanitizeState` 有界序列化后放进成功回执：

```json
{
  "result": {
    "ok": true,
    "action": { "id": "export_orders_csv", "description": "…" },
    "data": { "rows": 42, "file": "orders.csv" }
  }
}
```

边界：

| 维度 | 上限 |
| --- | --- |
| 嵌套深度 | 3（更深为 `"…"`） |
| 数组 | 20 项（末尾补「共 N 项」） |
| 对象字段 | 20 个（补「还有 N 个字段未显示」） |
| 字符串 | 300 字（截断 + `…`） |

`undefined` / 函数 / `symbol` 会被丢弃；`Map` / `Set` 转成数组；`Date` 走 `toJSON()`。
敏感真值在出站前换回 `&#123;&#123;p:…&#125;&#125;`。

## 错误

| 情况 | 结果 |
| --- | --- |
| `desc` 缺失 / 空白 | 注册时抛错 |
| `available` 返回字符串 | 快照 `unavailable` 带原因；执行时 `ACTION_UNAVAILABLE` |
| 缺必填参数 / 枚举不匹配 / 类型转不了 | `INVALID_PARAMS`（`run` 不会执行） |
| 确认被拒 | `PERMISSION_DENIED`（`run` 不会执行） |
| `run` 抛错 | `EXECUTION_FAILED`，错误信息反向脱敏后回给模型 |
| `expect` 超时 | `EXPECTATION_FAILED`（动作已执行，提示模型先观察再重试） |

## 示例

```ts
useAgentTool({
  id: "approve_all_pending",
  desc: "批量通过当前所有待审批订单（可能不止一条）",
  kind: "write",
  available: () => (pendingCount.value > 0 ? true : "当前没有待审批订单"),
  run: () => approveAllPending(),
});

useAgentTool({
  id: "export_orders_csv",
  desc: "导出当前筛选 / 搜索后的订单列表（CSV 或 JSON）",
  kind: "read",
  params: [{ name: "format", label: "导出格式（默认 csv）", values: ["csv", "json"], optional: true }],
  run: (args) => exportOrdersCsv(String(args.format ?? "csv")),
});

useAgentTool({
  id: "sync_crm",
  desc: "把当前全部订单同步到 CRM（不改变页面上的订单状态）",
  kind: "danger",
  confirm: true,
  run: () => syncCrm(),
});
```

案例：`cases/037-vue-function-tools`。
