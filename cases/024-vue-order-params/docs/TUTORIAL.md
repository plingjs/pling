# 参数语义：值域、动态选项与格式

> 目标读者：已经能让 agent 调动作，但发现它**经常把参数填错**的人。
> 前置：案例 023（复合动作 `steps`）、案例 018（带参数的动作 `params`）、
> 主教程 [`docs/GUIDE.md`](../../../docs/GUIDE.md) §3.5 / §3.10，设计文档
> [`docs/PERCEPTION-01.md`](../../../docs/PERCEPTION-01.md) §22。

## 介绍

### 参数只有类型，模型就只能猜

023 已经能让一条流程带参数：

```ts
params: [
  { name: "orderId", label: "订单号，例如 SO-1002" },
  { name: "status", label: "订单状态" },
  { name: "due", label: "预计回款日" },
  { name: "note", label: "备注" },
]
```

这段声明对模型说的是「给我四个字符串」。它不知道：

- 订单号必须**是当前列表里真实存在的**（`SO-9999` 不存在）；
- 状态只能是 `pending / approved / rejected`（它可能写「已通过」）；
- 日期必须是**真实存在的** `YYYY-MM-DD`（它可能写 `2026-13-40`）；
- 备注最多 20 个字（它可能写一整段）。

于是错误发生在最糟的位置：模型先发起 `update_order`，框架把流程走到弹窗里，
业务表单或后端才发现值不对。轻则白跑 10 步，重则写进一条脏数据。

### 这一版：让参数自己说清「允许填什么」

还是同一条流程，只把 `params` 写细：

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
  steps: [/* 与 023 同样的写法：10 步 */],
};
```

模型拿到的 JSON Schema 里就带上了 `enum`、`minimum` / `maximum`、`minLength` / `maxLength`、
`pattern`、`format`。它填错时，框架在**确认与页面操作之前**返回一条能自救的错误：

```text
参数 due 需要是真实存在的日期（YYYY-MM-DD）（预计回款日，格式 YYYY-MM-DD（例如 2026-11-30）），
收到的是「2026-13-40」
```

业务侧没有多写一行校验代码 —— 它只是把「本来就知道的规则」写进了声明。

### 四个约束，刚好覆盖四类常见输入

| 参数 | 约束 | 解决的问题 |
| --- | --- | --- |
| `orderId` | `options` + `pattern` | 只能选**此刻真实存在**的订单；格式不对的 id 也不放行 |
| `status` | `values` | 封闭集合，编不出来 |
| `due` | `format: "date"` | 形状对但日子不存在的输入（`2026-02-30`）也拒绝 |
| `note` | `maxLength` | 长度上限，不用等业务表单报错 |

## 快速上手

```bash
pnpm --filter @plingjs/case-024-vue-order-params dev     # http://localhost:5173/demo/
```

演示默认用**脚本模型**（不联网、不花钱、每次一样）。右下角浮窗里点这几条：

1. **把 SO-1002 改成已通过，回款日 2026-11-30，备注「催款」**
   - 1 次 `update_order`，10/10 步；
   - 表格里状态、备注、回款日一起变；
   - 「最近操作」只有 1 行，点开是逐步明细。
2. **（故意传错）回款日写成 2026-13-40**
   - 执行前报 `INVALID_PARAMS`；
   - 弹窗**没有打开**、搜索框**没有变化**、订单**没有被改**；
   - 对话里给出「需要真实存在的日期」。
3. 手动删掉 `SO-1001`，看右上角控制台的「带约束的参数」：
   - `orderId:42 项` → `orderId:41 项`；
   - `scroll_orders` 的上界也从 42 变成 41。**没有刷新页面，也没有手动通知框架。**

打开某一行的编辑弹窗，再点一次任务：弹窗里的 `dialog_status` / `dialog_due` / `dialog_note`
各自也带着同一套约束 —— 流程外层的参数正确，不代表内层动作可以绕过校验。

## 详细功能

### 1. 静态值域：`values`

```ts
{ name: "status", label: "订单状态", values: ["pending", "approved", "rejected"] }
```

- 生成 JSON Schema 的 `enum`；
- 模型只能在这几个值里挑；
- 传错时报错会列出允许值：

```text
参数 status 只能是 pending / approved / rejected（订单状态），收到的是「已通过」
```

适合：状态机、类型枚举、少量固定选项。**不适合**：会随数据变化的列表（用 `options`）。

### 2. 动态选项：`options`

```ts
{
  name: "orderId",
  label: "订单号，例如 SO-1002",
  options: () => orders.value.map((order) => ({ value: order.id, label: order.customer })),
}
```

`options` 是一个**同步回调**，每次需要 schema 时重新执行：

- 组件重新渲染后取快照 → 重新读；
- 每次执行前校验参数 → 再读一次。

所以「删掉一条订单之后，它立刻从选项里消失」不需要任何手动刷新。

选项可以写成三种形状：

```ts
options: () => ["SO-1001", "SO-1002"]                       // 只有值
options: () => [{ value: "SO-1001", label: "ACME" }]        // 值 + 人话
options: () => orders.map((order) => ({ value: order.id, label: order.customer }))
```

#### `label` 会进模型看到的说明（但只抄前 8 个）

模型需要知道的不只是 id，还包括「这个 id 是谁」。所以动态选项的 `description` 是：

```text
订单号，例如 SO-1002（当前 42 个可选值：SO-1001（ACME） / SO-1002（Globex） / … …（共 42 个））
```

为什么只抄前 8 个：完整的 42 个值已经在 `enum` 里，再抄一遍描述会让工具 schema 成倍变长；
前 8 个足够让模型建立「订单号 ↔ 客户」的对应关系。

#### 选项读取失败不会拖垮整份 schema

```ts
options: () => {
  throw new Error("接口 502");
}
```

这一次快照里这个参数没有 `enum`，但动作仍然在；描述会如实写
`（选项读取失败：接口 502）`。模型不会因此拿到一份坏掉的工具清单。

> `options` 应该是**便宜、同步、只读**的：它会在每次快照和每次执行前被调用。
> 慢查询 / 网络请求请提前放进页面状态，让 `options` 只读现成的数组。

### 3. 数字边界：`min` / `max`

```ts
{ name: "position", label: "滚到第几条", type: "number", min: 1, max: () => sorted.value.length }
```

- 常数：`min: 0`、`max: 10000`；
- 函数：每次重新求值，适合「上界是当前列表长度」；
- 生成 `minimum` / `maximum`；
- 执行前越界会报：

```text
参数 position 不能大于 42（滚到第几条），收到的是 99
```

案例里 `scroll_orders.position` 就是动态上界：删掉一条订单后，`maximum` 从 42 变 41。

### 4. 字符串长度：`minLength` / `maxLength`

```ts
{ name: "note", label: "备注，最多 20 个字符", maxLength: 20 }
```

长度按 **Unicode 码点**算（`[...text].length`），不是一个 UTF-16 code unit，
所以 emoji 不会被算成两个字符。错误里会带上实际长度：

```text
参数 note 最多 20 个字符（备注，最多 20 个字符），收到的是「…」（24 个字符）
```

### 5. 正则：`pattern`

```ts
{ name: "orderId", label: "订单号", pattern: /^SO-\d{4}$/ }
// 也可以写成字符串："^SO-\\d{4}$"
```

- 生成 `pattern`（只写源码，不带 `/.../`）；
- 执行前用 `new RegExp(pattern)` 校验；
- 正则写错时，**schema 仍然带着它**（开发期能看见），运行时跳过这项校验，不让「声明写错」把执行崩掉。

### 6. 真实日期：`format: "date"`

```ts
{ name: "due", label: "预计回款日，格式 YYYY-MM-DD", format: "date" }
```

它比 `pattern: /^\d{4}-\d{2}-\d{2}$/` 多一步：**日子必须真实存在**。

| 输入 | 结果 |
| --- | --- |
| `2026-11-30` | ✅ |
| `2026-02-28` | ✅ |
| `2026-02-30` | ❌ 二月没有 30 号 |
| `2026-13-40` | ❌ 没有十三月 |
| `2026/11/30` | ❌ 形状不对 |

实现是 `Date.UTC(year, month - 1, day)` 再逐项比对年月日 —— 不依赖本地时区，也不会被
`new Date("2026-02-30")` 自动进位的宽松解析骗过去。

> 只支持 `YYYY-MM-DD`。带时间、带时区、本地化格式（`2026年11月30日`）目前不支持；
> 需要的话先让模型规整，或在 `run` 里自己解析。

### 7. 校验发生在哪里（时序很重要）

一次动作的流水线是：

```text
查绑定 → 解析 JSON → **参数校验** → 权限决策 → 可用性 → 执行 → 落定 → 证据
```

参数校验在**权限决策之前**：

- 参数不合法 → 直接返回 `INVALID_PARAMS`，**不会弹确认框**；
- 因此也不会走到页面操作 —— 弹窗不打开、搜索框不变、业务数据不动。

复合动作还有两层：

1. **外层参数**在流程启动前校验（`update_order` 的四个参数）；
2. **每一步自己的参数**在执行到那一步时再校验（`dialog_due` 的 `format: "date"`）。

这样即使模型绕过外层直接调内层动作，约束仍然生效。

### 8. 类型规整：先救再拒

模型常把数字写成字符串。框架的顺序是：

```text
按声明类型规整 → 枚举比较 → 数值范围 / 长度 / 正则 / 日期
```

所以：

```ts
values: [1, 2, 3]  // 模型传 "2" → 规整成 2 → 通过
values: [1, 2, 3]  // 模型传 4   → 规整成 4 → 不在枚举里 → 拒绝
```

`"2"` 和 `2` 是同一个值，不该因为写法不同被拒；真的转不了才报错。

## API 参考

### `ToolParam`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `name` | `string` | 必填 | 参数名，也是 `run` 收到的键 |
| `label` | `string` | 必填 | 一句话说明（模型的唯一依靠） |
| `type` | `"string" \| "number" \| "boolean"` | `"string"` | 类型 |
| `optional` | `boolean` | `false` | 是否可选（默认必填） |
| `values` | `readonly (string \| number)[]` | —— | 静态封闭集合 → `enum` |
| `options` | `() => readonly ParamOption[]` | —— | 动态封闭集合，每次快照 / 执行前重新读 |
| `min` / `max` | `number \| (() => number)` | —— | 数字边界，函数形式动态求值 |
| `minLength` / `maxLength` | `number` | —— | 字符串长度（按 Unicode 码点） |
| `pattern` | `RegExp \| string` | —— | 正则约束 |
| `format` | `"date"` | —— | 语义格式；`date` = 真实存在的 `YYYY-MM-DD` |

### `ParamChoice` / `ParamOption`

```ts
interface ParamChoice {
  value: string | number;
  label?: string;       // 给人（也给模型）看的名字
}

type ParamOption = string | number | ParamChoice;
```

### 导出函数

```ts
import {
  toJsonSchema,             // ToolParam[] → JsonSchema（动态部分在这里求值）
  normalizeDeclaredArgs,    // schema + args → 规整后的 args（失败抛 ActionError）
  hasDynamicParams,         // 是否含 options / 函数 min / max
  schemaOf,                 // ToolParam[] | JsonSchema → JsonSchema
} from "@plingjs/core";
```

### `Binding.resolveParams`

当声明里有动态参数时，Vue 适配器会额外绑定：

```ts
resolveParams?: () => JsonSchema;
```

`registry.snapshot()` 和 `executor` 都优先用它，而不是注册时那份静态 schema。
这是「注册时算一次」和「每次用的时候算」之间的分界线。

### 错误码

| 情况 | 错误码 | 消息特征 |
| --- | --- | --- |
| 缺必填 | `INVALID_PARAMS` | `缺少必填参数 note（…）` |
| 不在枚举 | `INVALID_PARAMS` | 列出前 8 个允许值；超过时报总数 |
| 数字越界 | `INVALID_PARAMS` | `不能小于 / 不能大于 …` |
| 长度不符 | `INVALID_PARAMS` | `最多 N 个字符 …（实际 M 个字符）` |
| 正则不匹配 | `INVALID_PARAMS` | `需要匹配 ^SO-\d{4}$` |
| 日期不存在 | `INVALID_PARAMS` | `需要是真实存在的日期（YYYY-MM-DD）` |

## 底层原理

```text
v-tool 的 params
  → schemaOf(params)                    注册时先算一份
  → hasDynamicParams(params)?
       是 → binding.resolveParams = () => schemaOf(params)
  → registry.snapshot()
       binding.resolveParams?.() ?? descriptor.params
  → 工具清单（模型看到 enum / bounds / pattern / format）
  → executor.execute()
       1. JSON.parse
       2. validateArgs(原语)
       3. normalizeDeclaredArgs(binding.resolveParams?.() ?? descriptor.params, args)
       4. 权限决策 → …（参数错时走不到这里）
```

三个关键决定：

1. **求值点放在取快照 / 执行前**，而不是注册时：页面数据会变，schema 必须跟着变。
2. **校验放在权限之前**：不让用户为一个参数都不全的调用点「批准」。
3. **声明式参数与 JSON Schema 共用一套校验**：手写 schema 也能得到同样的错误信息；
   只是动态刷新需要 `resolveParams` / `options` 这种声明式写法。

## 怎么验的

```bash
pnpm --filter @plingjs/core test        # 127 passed（含 params 的 23 条）
pnpm --filter @plingjs/case-024-vue-order-params test   # 86 passed + 1 skipped
```

| 验什么 | 在哪 |
| --- | --- |
| 四类约束进 schema / 动态选项刷新 / 选项读取失败 / 数字范围 / 长度 / 正则 / 真实日期 | `packages/core/test/params.test.ts` |
| Vue 指令的 `resolveParams` 接线与签名稳定 | `packages/vue/test/params.test.ts` |
| 案例：约束进 schema、删除后选项与上界同步变化、四种非法值都在执行前拒绝 | `cases/024-vue-order-params/test/params.test.ts` |
| 案例端到端：正确参数走完 10 步；错误参数零副作用 | `test/demo-dock.test.ts` |
| 真模型：一句请求 → 1 次 `update_order`、10/10 步、三项都写对 | `test/real-model.test.ts`（`PLING_REAL_MODEL=1`） |

真模型跑法（**默认跳过，会花 token**）：

```bash
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-024-vue-order-params test real-model
```

实测（DeepSeek `deepseek-chat`）：一句「把 SO-1002 改成已通过，回款日 2026-11-30，备注『催款』」
→ 1 次 `update_order`、10/10 步；业务结果是状态「已通过」、回款日 `2026-11-30`、备注「催款」；
「最近操作」1 行。

## 已知限制

- **`options` 必须是同步的**：每次快照都会调用，别在里面发请求。异步数据请先放进页面状态。
- **动态选项的全量值仍在 `enum` 里**：42 个订单号是 42 个字符串；这比逐个动作便宜得多，
  但确实随数据线性增长。上千条时应该考虑「先搜索、再操作」的收敛方式，而不是把全表塞进 schema。
- **`label` 只抄前 8 个进 description**：完整对应关系模型看不到；如果要让模型基于客户名决策，
  应把客户名放进 `v-record` / `useAgentState`，而不是指望参数的 `label`。
- **`format` 目前只有 `date`**：没有 `datetime` / `time` / `email` / `uri` 等语义格式。
- **没有跨字段约束**：「结束日期必须晚于开始日期」这类规则不在参数层；写在 `run` 或业务表单里。
- **正则运行时语法错误会被跳过**：schema 里仍然有它，开发期能看到；但执行时不会因此崩。
  这是刻意的（声明写错不该让整个动作不可用），代价是错误要到别的层才发现。
- **手写 JSON Schema 不支持自动动态刷新**：要么用声明式 `params` + `options`，要么自己提供
  `resolveParams`。
- **目前只有 Vue 适配器**：`options` / `resolveParams` 是 `@plingjs/vue` 接进来的；
  React / 原生适配器未做（core 的 `Binding.resolveParams` 已经框架无关，适配器可以直接用）。

## 文件地图

| 文件 | 内容 |
| --- | --- |
| `packages/core/src/params.ts` | `ToolParam` / `toJsonSchema` / `normalizeDeclaredArgs` / 真实日期校验 |
| `packages/core/src/types.ts` | `Binding.resolveParams` |
| `packages/core/src/registry.ts` | 快照时优先用 `resolveParams()` |
| `packages/core/src/executor.ts` | 执行前校验，位于权限决策之前 |
| `packages/vue/src/directive.ts` | `hasDynamicParams` → 绑定 `resolveParams`；参数签名 |
| `src/components/OrderAdmin.vue` | `update_order` 的四类约束 + 10 步流程；`scroll_orders` 动态上界 |
| `src/components/EditDialog.vue` | 弹窗字段动作的约束（`dialog_status` / `dialog_due` / `dialog_note`） |
| `demo/scripted-llm.ts` | 正确任务 + 故意传错任务 |
| `demo/DemoConsole.vue` | 「带约束的参数」读数 |
