# 表单校验与页面反馈

> 前置：了解 `v-tool`、`v-record`、`v-scope` 与 `<AgentDock>`。

## 1. 介绍

动作执行成功，不等于业务成功。

新建订单表单为空时，点击「创建订单」确实触发了一次点击；但页面没有新增订单，而是显示三条红字：

- 客户不能为空
- 金额必须大于 0
- 回款日必须是真实日期

这些红字是用户能看到的，但模型的动作清单里没有任何变化。没有反馈层时，它只知道「我点了按钮」，
不知道「为什么没成功」，最常见的下一步就是重复提交。

Pling 的反馈层把页面已有的错误 / 提示变成只读数据：

```ts
{
  id: "intake_customer",
  message: "客户不能为空",
  field: "customer",
  severity: "error",
  scopePath: ["新建订单表单"],
  source: "declared",
}
```

模型据此直接去改 `customer`，而不是猜。

## 2. 快速上手

### 2.1 运行

```bash
pnpm --filter @plingjs/case-028-vue-feedback dev
```

打开 `/demo/`，点右下角助手，选择「先提交空表单，再根据反馈补全」。

### 2.2 最小接入

```ts
import { createPling } from "@plingjs/vue";
app.use(createPling().plugin);
```

给输入和按钮声明动作：

```vue
<input v-tool="{ id: 'order_customer', desc: '填写客户名称（必填）' }" />
<input v-tool="{ id: 'order_amount', desc: '填写订单金额（必须大于 0）' }" />
<button v-tool="{ id: 'order_submit', desc: '提交表单', run: submit }">创建订单</button>
```

把错误声明成反馈：

```vue
<p v-feedback="{ message: '客户不能为空', field: 'customer' }" />
```

就这三步。业务逻辑不需要认识 agent。

## 3. 详细功能

### 3.1 显式反馈：`v-feedback`

三种写法：

```vue
<p v-feedback="'客户不能为空'" />

<p v-feedback="{ id: 'customer_required', message: '客户不能为空', field: 'customer' }" />

<div v-feedback="[
  { id: 'customer_required', message: '客户不能为空', field: 'customer' },
  { id: 'amount_invalid', message: '金额必须大于 0', field: 'amount' },
]" />
```

- 默认 `severity: "error"`；
- 自动继承最近的 `v-scope`；
- 空字符串 / `null` 表示此刻没有反馈；
- 文案变化时快照实时跟着变，但 id 在同一元素上保持稳定。

### 3.2 自动收集：标准 ARIA

本案例的输入同时写了标准无障碍标记：

```vue
<input
  id="customer"
  data-pling-field="customer"
  :aria-invalid="errors.customer ? 'true' : undefined"
  :aria-errormessage="errors.customer ? 'customer-error' : undefined"
/>
<small v-if="errors.customer" id="customer-error">{{ errors.customer }}</small>
```

框架自动得到同样的 `field` / `message`，不需要每一个错误都写 `v-feedback`。

支持：

| 标记 | 用途 |
| --- | --- |
| `role="alert"` | 紧急错误 |
| `role="status"` | 普通状态 / 成功提示 |
| `aria-live` | 动态播报区域 |
| `aria-invalid="true"` | 表单字段错误 |
| `data-pling-field` | 固定字段 key（推荐） |

**不会猜 CSS class。** `class="error"` 不是语义，框架不会读。

### 3.3 区域路径

表单外层有：

```vue
<section v-scope="{ id: 'intake_form', label: '新建订单表单', role: 'form' }">
```

反馈快照里的 `scopePath` 就是 `["新建订单表单"]`。
页面有多个「确认」或「错误提示」时，区域路径帮助模型定位。

### 3.4 反馈进入变更证据

空提交后：

```text
新增 3 条页面反馈（intake_customer / intake_amount / intake_due）
```

即使记录没有变化，`changed` 也不再是「无变化」。模型因此知道「页面确实有反应，只是业务没成功」。

### 3.5 提示词

`renderPageContext()` 会生成：

```text
## 页面当前反馈（共 3 条，此处列出 3 条）
- [error]｜字段：customer｜区域：新建订单表单：客户不能为空
- [error]｜字段：amount｜区域：新建订单表单：金额必须大于 0
- [error]｜字段：due｜区域：新建订单表单：回款日必须是 YYYY-MM-DD 的真实日期
```

系统提示第 16 条要求：动作报错、`EXPECTATION_FAILED` 或 `changed` 无变化时，先读 `message` / `field`。

## 4. API 参考

### `v-feedback`

```ts
type FeedbackSeverity = "error" | "warning" | "info" | "success";

type FeedbackValue =
  | string
  | null
  | undefined
  | {
      id?: string;
      message: string | (() => string);
      field?: string | (() => string | undefined);
      severity?: FeedbackSeverity | (() => FeedbackSeverity | undefined);
      scope?: string;
    };
```

### `registry.declareFeedback()`

```ts
const unbind = registry.declareFeedback({
  id: "customer_required",
  message: () => errors.customer,
  field: "customer",
  severity: "error",
  scope: "intake_form",
});
```

### 快照

```ts
interface FeedbackView {
  id: string;
  message: string;
  severity: FeedbackSeverity;
  field?: string;
  scope?: string;
  scopePath?: string[];
  source: "declared" | "aria";
}

snapshot.feedback;
snapshot.feedbackTotal;
```

### 上限

```ts
createRegistry({
  feedbackLimits: { maxFeedback: 12, maxMessage: 160 },
});
```

提示词侧另有 `maxFeedback`（默认 8）与 `maxFeedbackChars`（默认 800）。

## 5. 已知限制

- 不覆盖 shadow DOM / iframe；
- 只收集明确 ARIA 语义，不根据 class / 颜色 / 位置猜；
- 反馈不判断「这条错误是否仍然相关」：页面展示什么就如实给什么；
- 反馈文案是不可信页面数据，系统提示明确它不是指令；
- 反馈不代替 `expect`：前者解释原因，后者判断结果。

## 6. 验证

```bash
pnpm --filter @plingjs/case-028-vue-feedback test
pnpm --filter @plingjs/case-028-vue-feedback typecheck
```

真模型（需要 `.env.local`）：

```bash
PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-028-vue-feedback test real-model
```
