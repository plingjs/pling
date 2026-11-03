# 参数语义：值域、动态选项与格式

> 一句话：**别让模型猜。** 把「这个参数允许填什么」写进 `params`，
> 模型填错时会在执行之前拿到一条能自救的错误。

## 它解决什么问题

只有 `name` + `label` 的参数，对模型来说就是「给我一个字符串」。它不知道：

- 订单号必须是当前列表里真实存在的；
- 状态只能是 `pending / approved / rejected`；
- 日期必须真实存在（`2026-02-30` 是错的）；
- 备注最多 20 个字。

于是错误发生在最糟的位置：确认弹了、流程跑了、弹窗开了，业务表单才发现值不对。

## 六种约束

```ts
const updateOrder = {
  id: "update_order",
  kind: "write",
  desc: "更新订单的状态、预计回款日与备注",
  params: [
    {
      name: "orderId",
      label: "订单号，例如 SO-1002",
      pattern: /^SO-\d{4}$/,
      options: () => orders.value.map((order) => ({ value: order.id, label: order.customer })),
    },
    { name: "status", label: "订单状态", values: ["pending", "approved", "rejected"] },
    { name: "due", label: "预计回款日，格式 YYYY-MM-DD", format: "date" },
    { name: "note", label: "备注，最多 20 个字符", maxLength: 20 },
  ],
  steps: [/* … */],
};
```

| 写法 | 变成什么 | 什么时候用 |
| --- | --- | --- |
| `values` | `enum` | 固定状态机 / 类型枚举 |
| `options` | 每次重新求值的 `enum` | 下拉项来自当前数据 |
| `min` / `max` | `minimum` / `maximum`，可写函数 | 金额、位置、数量 |
| `minLength` / `maxLength` | 同名字段，按 Unicode 码点 | 备注、标题 |
| `pattern` | `pattern` | 编号格式 |
| `format: "date"` | `format` + 真实日历校验 | 日期 |

## 动态选项会自己刷新

`options` 在**每次取快照、每次执行前**重新执行：

```ts
options: () => orders.value.map((order) => ({ value: order.id, label: order.customer }))
```

删掉一条订单之后，它立刻从 `enum` 里消失 —— 不需要手动刷新 schema，也不需要通知框架。

模型看到的描述会带上前 8 个 `值（label）`：

```text
订单号，例如 SO-1002（当前 42 个可选值：SO-1001（ACME） / SO-1002（Globex） / … …（共 42 个））
```

完整值仍在 `enum` 里；只抄前 8 个是为了不让 description 随数据线性膨胀。

::: tip `options` 要保持便宜
它会被反复调用。只读现成数组；不要在 `options` 里发请求。
选项读取失败不会拖垮工具清单：动作仍然可用，描述会写「选项读取失败：…」。
:::

## 校验发生在哪里

```text
查绑定 → 解析 JSON → 参数校验 → 权限决策 → 可用性 → 执行
```

参数校验在**权限决策之前**：

- 不合法 → `INVALID_PARAMS`，不会弹确认框；
- 不会走到页面操作 —— 弹窗不打开、搜索框不变、业务数据不动。

错误信息是可行动的：

```text
参数 due 需要是真实存在的日期（YYYY-MM-DD）（预计回款日），收到的是「2026-13-40」
参数 status 只能是 pending / approved / rejected（订单状态），收到的是「已通过」
```

复合动作还有第二层：每一步执行时，仍按**那一步自己的参数声明**校验。
即使模型绕过外层直接调弹窗里的 `dialog_due`，`format: "date"` 仍然生效。

## 类型规整：先救再拒

```text
按声明类型规整 → 枚举比较 → 数值范围 / 长度 / 正则 / 日期
```

```ts
values: [1, 2, 3]
// 模型传 "2" → 规整成 2 → 通过
// 模型传 4   → 不在枚举里 → 拒绝
```

`"2"` 和 `2` 是同一个值，不该因为写法不同被拒；真的转不了才报错。

## API

```ts
interface ToolParam {
  name: string;
  label: string;
  type?: "string" | "number" | "boolean";
  optional?: boolean;
  values?: readonly (string | number)[];
  options?: () => readonly ParamOption[];
  min?: number | (() => number);
  max?: number | (() => number);
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp | string;
  format?: "date";
}

interface ParamChoice {
  value: string | number;
  label?: string;
}

type ParamOption = string | number | ParamChoice;
```

导出的工具函数（`@plingjs/core`）：

- `toJsonSchema(params)` —— 声明式参数 → JSON Schema（动态部分在这里求值）
- `normalizeDeclaredArgs(schema, args)` —— 规整 + 校验，失败抛 `ActionError`
- `hasDynamicParams(params)` —— 是否含 `options` / 函数 `min` / `max`
- `schemaOf(params)` —— 数组或 JSON Schema 统一成 schema

## 已知限制

- `options` 必须同步；异步数据先放进页面状态。
- 动态选项的全量值仍在 `enum` 里；上千条时应改成「先搜索、再操作」。
- `label` 只抄前 8 个进 description；需要模型按客户名决策时，把客户名放进 `v-record`。
- `format` 目前只有 `date`。
- 没有跨字段约束（「结束日期晚于开始日期」写在 `run` 或业务表单里）。
- 手写 JSON Schema 不支持自动动态刷新；用声明式 `params` + `options`，
  或自己实现 `Binding.resolveParams`。
- 目前只有 Vue 适配器。

## 完整案例

`cases/024-vue-order-params`（从 023 复制）：

- 浮窗里点「把 SO-1002 改成已通过，回款日 2026-11-30，备注『催款』」→ 1 次 `update_order`、10/10 步；
- 点「（故意传错）回款日写成 2026-13-40」→ 执行前拒绝，页面零副作用；
- 手动删掉 SO-1001 → 控制台里 `orderId` 从 42 项变 41 项，滚动上界同步变化。

教程：`cases/024-vue-order-params/docs/TUTORIAL.md`；设计出处：`docs/PERCEPTION-01.md` §22。
