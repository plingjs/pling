# 005 · 订单后台（复杂场景）教程

> 本教程针对 `cases/005-vue-order-admin`。它把 004 之后我们「老实说的三个风险」各自做成一个真实场景，并给出解法。

## 介绍

004 定下了主路径：元素级 `v-tool`。但把它放到真实业务页面上，会立刻撞上三件事。这一版不再讨论「能不能声明」，而是讨论**声明之后会出什么问题**。

| 风险 | 现象 | 本版解法 |
| --- | --- | --- |
| 自定义组件的 DOM 模拟不准 | 点了没反应，还不报错 | `fidelity` 自动推断 + 可覆盖；低保真度结果带 `warning` |
| 列表场景 action 会爆 | 100 行数据 = 200 个动作，token 吃不消 | `scope` + `setActiveScopes()` 作用域裁剪 |
| 输入不是一次 `type` 就完事 | 填了值但没提交，列表没变 | 新增 `press` 原语，补上「聚焦 → 输入 → 回车」序列 |

场景：订单后台。搜索（输入 + 回车）、状态筛选（自定义下拉）、排序（自定义控件）、42 行订单表格（每行审批 / 删除）。

## 快速上手

```bash
pnpm --filter @pageelf/case-005-vue-order-admin dev      # 打开 /demo/
pnpm --filter @pageelf/case-005-vue-order-admin test     # 20 个用例
pnpm --filter @pageelf/case-005-vue-order-admin build
```

左栏业务页面，右栏面板。面板顶部会显示「已声明可用 91 → 裁剪后暴露 27」，以及每个动作的风险等级 / 保真度徽章。

## 详细功能

### 风险一：自定义组件的保真度

两个自定义组件的对比是这个场景的重点：

| 控件 | 情况 | `fidelity` | 结果 |
| --- | --- | --- | --- |
| `SortToggle` | 自定义组件，根元素不是点击目标，**没给 `run`** | `low` | 返回 `{ ok: true, fidelity: "low", warning: "仅 DOM 模拟，效果未验证" }`，**实际没生效** |
| `StatusSelect` | 自定义下拉（非原生 `<select>`），**给了 `run`** | `high` | 注入，筛选确实成功 |
| `search_submit` | 原生 `<button>` | `high` | DOM 模拟可靠 |

推断规则：

```
给了 run                    → high（注入，保证触发）
原生可交互元素（button/a/input/select/textarea/option/summary） → high（DOM 模拟可靠）
其余                        → low（DOM 模拟可能不生效）
```

可以用 `fidelity` 字段显式覆盖。低保真度的动作**照常执行**，但结果里带 `warning`——让模型知道「我按了，但不保证有用」，而不是静默失败。

### 风险二：列表 action 爆炸 → 作用域裁剪

42 行**全部渲染**（都在 DOM 里）= 84 个行内动作，加上 7 个全局动作（搜索 3 个 + 状态 + 排序 + 上下翻窗），共 91 个。

```html
<button v-tool="{ id: `approve@order:${order.id}`, scope: `order:${order.id}`, desc: `审批通过订单 ${order.id}` }">审批</button>
```

页面侧只把「当前窗口的 10 行」设为活跃：

```ts
watchEffect(() => {
  pageelf.setActiveScopes(windowed.value.map((order) => `order:${order.id}`));
});
```

效果：**已声明可用 91 → 暴露 27**（行内动作 84 → 20）。移动窗口，暴露的订单随之改变。

注意：**裁剪不是删除**。被裁掉的动作仍在注册表里，`snapshot.total` 会把它算进去——所以「裁剪了多少」是可观测的。

### 风险三：输入是元素序列，不是一次赋值

搜索框声明了**两个**动作：

```html
<input v-model="query" @keydown.enter="submitSearch" v-tool="[
  { id: 'search_query', action: 'fill',  desc: '输入订单号或客户关键词' },
  { id: 'search_enter', action: 'press', key: 'Enter', desc: '按回车执行搜索' },
]" />
```

测试证明了：

- 单独 `type("SO-1024")` → 列表**不变**（42 行）；
- `type(...)` + `press(Enter)` → 真正筛选（1 行）。

所以原语表补进了 `press`（派发 `keydown` + `keyup`）。一个元素挂多个 `v-tool`（传数组）也是这一版加的能力。

### 一个元素挂多个动作

```html
v-tool="[ { id: 'search_query', action: 'fill', ... }, { id: 'search_enter', action: 'press', key: 'Enter', ... } ]"
```

为什么不是「一个动作带多个步骤」？因为「聚焦 → 输入 → 回车」每一步都应该是模型可以自己组合的原子操作——这样它才能中途改主意（比如先只输入、看看建议列表再决定）。

## API 参考

### `v-tool` 的 `ToolOptions`（本版新增字段加粗）

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `desc` | `string` | 必填 | 给 agent 的说明 |
| `id` | `string` | 自动生成 | 稳定 id |
| `kind` | `"read" \| "write" \| "danger"` | `write` | 风险等级 |
| `action` | `"click" \| "fill" \| "select" \| "press"` | 自动推断 | 覆盖动作类型 |
| **`key`** | `string` | `Enter` | `action: "press"` 时按哪个键 |
| **`scope`** | `string` | — | 作用域 id；省略 = 全局动作，永不裁剪 |
| **`fidelity`** | `"high" \| "low"` | 自动推断 | 覆盖保真度 |
| `run` | `(value?) => void` | — | 注入行为 |

### 原语（本版新增 `press`）

| primitive | 参数 | kind 下限 |
| --- | --- | --- |
| `click` | — | write |
| `type` | `{ text }` | write |
| `select` | `{ value }` | write |
| `scroll` | `{ to?: "top" \| "bottom" \| "element" }` | read |
| `navigate` | — | read |
| **`press`** | `{ key }` | write |

### `PageelfElement`

| 成员 | 说明 |
| --- | --- |
| `registry` | 底层注册表 |
| `plugin` | `app.use(pageelf.plugin)` |
| `setActiveScopes(scopes)` | 设置当前活跃作用域；不在其中且非全局的动作不进快照 |

### 快照与执行结果

```ts
interface Snapshot {
  actions: ActionView[];   // 只含此刻可用 + 在活跃作用域内的动作
  state: Record<string, unknown>;
  total: number;           // 已声明且可用、但未裁剪前的总数
}

interface ActionView {
  id; primitive; description; kind; params;
  scope?: string;
  fidelity: "high" | "low";
}
```

`runtime.execute()` 的成功结果：`{ result: { ok: true } }`；低保真度为 `{ result: { ok: true, fidelity: "low", warning: "仅 DOM 模拟，效果未验证" } }`。

## 已知限制

- `scope` 要**开发者手写**，还要自己维护「当前窗口」——裁剪逻辑和业务逻辑耦合在一起，容易忘记同步。
- 被裁掉的动作，模型**不知道它们存在**。它只会看到 27 个动作，无法表达「我要操作第 30 行的订单」。这不是实现缺陷，是这一版设计的直接后果。
- 元素 id 里含 `@` / `:`（如 `approve@order:SO-1001`），直接当 OpenAI 的 function name 是不合法的，接入真实模型前需要一层名字映射。

## 下一步

`cases/006-vue-auto-scope`（把裁剪自动化，并且让模型知道「还有更多」+「怎么找」）。
