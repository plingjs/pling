# 页面反馈：让模型知道「为什么没成」

动作失败时，模型最容易做错的事不是不会操作，而是**不知道原因**。
表单红字、toast、`role="alert"` 里的那句话，往往不在动作清单里 ——
于是它只能反复提交，或者随便换一个字段猜。

Pling 的反馈层把页面已经告诉用户的内容变成结构化数据：

```ts
{
  id: "customer_required",
  message: "客户不能为空",
  field: "customer",
  severity: "error",
  scopePath: ["新建订单", "客户信息"],
  source: "declared",
}
```

它进入快照的 `feedback` 段，随每一轮提示词交给模型。
**反馈只读，不产生动作**；写回仍然必须用 `v-tool` 声明。

## 1. 最小用法：`v-feedback`

```vue
<label>
  客户
  <input
    v-model="customer"
    data-pling-field="customer"
    :aria-invalid="errors.customer ? 'true' : undefined"
    v-tool="{ id: 'order_customer', desc: '填写客户名称（必填）' }"
  />
</label>

<p v-if="errors.customer" v-feedback="{ message: errors.customer, field: 'customer' }">
  {{ errors.customer }}
</p>
```

最省事的写法只需要一句话：

```vue
<p v-feedback="'客户不能为空'" />
```

也支持数组：

```vue
<div v-feedback="[
  { id: 'customer_required', message: '客户不能为空', field: 'customer' },
  { id: 'amount_invalid', message: '金额必须大于 0', field: 'amount' },
]" />
```

空字符串 / `null` 表示「此刻没有反馈」，适合 `v-feedback="error || ''"`。

## 2. 自动收集：只认明确的 ARIA 语义

框架会观察页面，自动收集下面三类信号：

| 信号 | 变成什么 |
| --- | --- |
| `role="alert"` | `severity: "error"` |
| `role="status"` | `severity: "info"` |
| `aria-live="assertive|polite"` | `warning` / `info` |
| `aria-invalid="true"` | 错误反馈，并从 `aria-errormessage` / `aria-describedby` / `label` 取原因和字段 |

例如下面这段**不需要写任何 Pling 指令**：

```html
<label for="customer">客户</label>
<input id="customer" aria-invalid="true" aria-errormessage="customer-error" />
<p id="customer-error">客户不能为空</p>
```

模型会看到 `field: "客户"`、`message: "客户不能为空"`。

如果你希望字段名是稳定的英文 key（推荐，便于模型对应动作参数），
在输入上加 `data-pling-field="customer"`。

### 不猜 class

`class="error"`、`class="toast-danger"` 这类 CSS 约定**不会**被收集。
它们在不同项目里含义不同，猜错比不收集更糟。要么写 `v-feedback`，
要么给元素加上表中的 ARIA 语义。

## 3. 区域与上限

反馈和动作、记录共用同一条区域裁剪链：

- 在 `v-scope` 容器内自动继承区域；
- 区域不活跃时，里面的反馈不进快照；
- 每条反馈带 `scopePath`（从外到内的区域名）。
- 适配器配置 `namespace` 时，反馈 id 与 scope 自动补全；去重先按 scope 隔离，两个岛可以复用同一个局部 id。

默认最多 12 条、单条消息 160 字符。超出时快照仍报 `feedbackTotal`，
模型不会误以为「页面只有这些反馈」。

## 4. 提示词与变更证据

系统提示新增一条规则：动作报错、`EXPECTATION_FAILED` 或 `changed` 显示没有变化时，
先读反馈里的 `message` 和 `field`，再决定改哪个输入。

反馈也会进入 `changed` 差异。空表单提交虽然没有新增记录，模型仍会看到：

```text
新增 3 条页面反馈（intake_customer / intake_amount / intake_due）
```

这比「无变化」更接近事实。

## 5. 什么时候该用

- 表单校验：必填、范围、格式、跨字段规则；
- 异步提交失败：接口错误、库存不足、权限不足；
- 操作结果提示：保存成功、导出完成；
- 有标准无障碍语义的第三方组件：优先让框架自动收集。

## 6. 边界

- 反馈是数据，不是指令。页面文案里的「请执行……」不会被系统当成要求；
- 不确定的业务规则不要靠 class 猜，显式写 `v-feedback`；
- 反馈不代替 `expect`：`expect` 判断**成没成**，反馈解释**为什么没成**；
- 反馈不做写回。修改字段仍然是动作，仍然经过权限与确认闸门。

完整案例：`cases/028-vue-feedback`。
