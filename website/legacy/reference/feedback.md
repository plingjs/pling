# 页面反馈参考

## `v-feedback`

声明一条或多条只读页面反馈。

### 取值

```ts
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

type FeedbackSeverity = "error" | "warning" | "info" | "success";
```

也接受数组。空字符串 / `null` / `undefined` 表示没有反馈。

### 默认值

| 字段 | 默认 |
| --- | --- |
| `id` | 按元素生成的稳定 `feedback_*` |
| `severity` | `error` |
| `scope` | 最近的 `v-scope` |
| `source` | `declared` |

### 注意

- `v-feedback` 只读，不注册动作；
- 文案变化会触发重新登记，但 id 在同一元素上保持稳定；
- 同一 scope + 字段 + 级别 + 同一句话只进快照一次；显式声明与 ARIA 自动收集撞车时，显式声明优先。

## 命名空间

适配器配置 `namespace: "left"` 后，反馈 id 与 scope 会一起补全：

```ts
v-feedback="{ id: 'required', message: '请先填写', field: 'text' }"
// → { id: "left/required", scope: "left/form" }
```

语义上相同的一句话在不同 scope 里是两条反馈；同一 scope 里的显式与 ARIA 重复仍然只保留一条。
这样两个 Vue / React / 原生 JS 岛可以复用同一个局部反馈 id，而不会互相去重。

## 自动收集

收集范围：应用挂载后的 `document.body`，并排除 `data-pling-ui` 子树。

识别的选择器：

```text
[aria-invalid="true"]
[role="alert"]
[role="status"]
[aria-live]
```

字段来源（按顺序）：

1. `data-pling-field`
2. `aria-label`
3. `aria-labelledby`
4. `<label>`
5. `name`
6. `id`

`aria-invalid` 的消息来源（按顺序）：

1. `aria-errormessage` 指向的元素文本
2. `aria-describedby` 指向的元素文本
3. 原生 `validationMessage`
4. `<字段>的值无效`

## 快照结构

```ts
interface FeedbackView {
  id: string;
  message: string;
  severity: "error" | "warning" | "info" | "success";
  field?: string;
  scope?: string;
  scopePath?: string[];
  source: "declared" | "aria";
}
```

`snapshot.feedback` 是裁剪后的列表；`snapshot.feedbackTotal` 是总数。

## 注册表 API

```ts
registry.declareFeedback({
  id: "customer_required",
  message: () => errors.customer,
  field: "customer",
  severity: "error",
  scope: "intake_form",
});
```

返回取消声明函数。`message` / `field` / `severity` 都可以是函数，快照组装时实时读取。

## 上限

```ts
createRegistry({
  feedbackLimits: {
    maxFeedback: 12,
    maxMessage: 160,
  },
});
```

## 差异

`diffSnapshots()` 的 `feedback` 字段：

```ts
{
  added: string[];
  removed: string[];
  changed: string[];
  omitted: { added: number; removed: number; changed: number };
}
```

## 提示词配置

`renderPageContext(snapshot, { maxFeedback, maxFeedbackChars })`：

- `maxFeedback` 默认 `8`；
- `maxFeedbackChars` 默认 `800`。

`renderFeedback(snapshot, maxItems, maxChars)` 可单独生成反馈段。
