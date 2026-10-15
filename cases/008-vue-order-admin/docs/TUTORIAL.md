# 008 · 给存量 Vue 业务接入 pageelf（接入教程）

> 本教程针对 `cases/008-vue-order-admin`：框架收敛进 `packages/` 之后的第一个**纯业务案例**。
> 它同时是「如何接入」的说明书——因为这个目录里没有一行框架代码。

## 介绍

### 这个案例在仓库里的位置

```
packages/core   @pageelf/core   框架无关内核（注册表 / 原语 / 权限 / 执行流水线 / 循环）
packages/vue    @pageelf/vue    Vue 适配器（v-tool / v-scope / 目标解析 / 可见性裁剪 / AgentPanel）
cases/008-…     ← 本案例：只有业务
archive/001-007 框架收敛前的逐版快照（只读证据）
```

之前每一版案例都内联一份框架，用来验证「这一版的想法成立了没有」；现在想法稳定了，框架收进 `packages/`，案例只留业务。**这一版的成果就是这个结构本身**，以及一个能证明它成立的业务案例。

### 接入成本

一个存量 Vue 业务从零到「agent 能操作它」，需要做的只有三件事：

1. 装 `app.use(pageelf.plugin)`；
2. 在要暴露的交互元素上写 `v-tool="{ desc }"`；
3. 用 `v-scope` 把长列表圈起来（可选，但强烈建议）。

`<script setup>` 里的业务逻辑**一行不用改**。

## 快速上手

```bash
pnpm --filter @pageelf/case-008-vue-order-admin dev      # 打开 /demo/
pnpm --filter @pageelf/case-008-vue-order-admin test     # 8 个业务测试
```

左栏是业务页面，右栏是 `AgentPanel`：列出「模型此刻能看到的动作」、每个动作的风险等级与保真度，并能逐个执行。滚动左栏的列表，右栏暴露的动作会实时变化。

## 详细功能

### 1. 应用入口：三行

```ts
// demo/main.ts
import { createPageelf } from "@pageelf/vue";

const pageelf = createPageelf({
  // 注册期告警出口（候选不唯一、找不到目标等）。生产可传 () => {} 静音
  onWarn: (message) => console.warn(message),
});

const app = createApp(App);
app.use(pageelf.plugin); // 注册 v-tool / v-scope + provide
app.mount("#app");
```

### 2. 元素级声明：业务代码零改动

```html
<input v-model="query" @keydown.enter="submitSearch" v-tool="[
  { id: 'search_query', action: 'fill',  desc: '输入订单号或客户关键词' },
  { id: 'search_enter', action: 'press', key: 'Enter', desc: '按回车执行搜索' },
]" />
<button @click="submitSearch" v-tool="{ id: 'search_submit', desc: '执行搜索' }">搜索</button>
```

心智模型（004 定下的）：**`v-tool` ≈ 给元素的 `@click` 加一个「名字 + 说明」**。声明贴着元素，业务逻辑原样不动。

注意搜索是**两个动作**：`type` 只是填值，`press(Enter)` 才提交。这不是啰嗦，是让模型能自己组合（005 的结论）。

### 3. 容器级作用域：长列表不用手写裁剪

```html
<div class="table-wrap" v-scope="{ id: 'orders', label: '订单列表' }">
  <tr v-for="order in sorted" :key="order.id">
    <button v-tool="{ id: `approve@order:${order.id}`, desc: `审批通过订单 ${order.id}` }">审批</button>
    <button v-tool="{ id: `remove@order:${order.id}`, kind: 'danger', desc: `删除订单 ${order.id}` }">删除</button>
  </tr>
</div>
```

容器里 42 行 × 2 = 84 个动作，但快照里只有**当前滚到可见区的那部分**。被裁掉的不会被删掉——快照带元信息告诉模型「还有多少没展示」，并自动生成 `pageelf_scroll_orders` 这类探索动作。

业务侧什么都不用做：没有 `setActiveScopes`，没有窗口计算。

### 4. 保真度：谁为这个绑定背书

| 控件 | 声明 | 保真度 | 为什么 |
| --- | --- | --- | --- |
| `search_submit` | 原生 `<button>` | `high` | 原生元素，DOM 模拟可靠 |
| `SortToggle` | `<SortToggle v-tool="{…}" />`（无 `run`） | `auto` | 根元素是 div，框架自动定位到内层的 button |
| `StatusSelect` | `run: (value) => changeStatus(value)` | `high` | 开发者给了注入 |
| `ExportMenu` | 两个候选，未消歧 | `low` | 框架不知道该点哪个，注册期告警 |
| `ExportMenu` + `target: 'button.primary'` | 指定目标 | `high` | 消歧成功 |

`low` 的动作**照常执行**，但返回里带 `warning`——让模型知道「我按了，但不保证有用」，而不是静默失败。

### 5. 业务怎么接面板（框架不认识业务）

`AgentPanel` 来自框架包，**不允许 import 任何业务模块**。业务通过事件和插槽接进去：

```vue
<AgentPanel @executed="(e) => recordActivity(e.id, e.ok, e.detail)">
  <template #compose="{ execute, snapshot }">
    <button @click="composeSearch(execute)">输入关键词 → 回车搜索</button>
    <button @click="composeApproveFirst(execute, snapshot)">审批当前可见区第一条订单</button>
  </template>
</AgentPanel>
```

- `@executed` → 业务侧的审计日志（左栏「最近操作」就是它写的）
- `#compose` → 业务专属的组合示例，通过插槽参数拿到 `execute` / `snapshot`

这条边界是这次收敛的重点：**框架提供能力，业务决定怎么用**。

### 6. 面板必须脱离文档流

`demo/App.vue` 里右栏是 `position: sticky` + `height: calc(100vh - 48px)` + 自己滚动。

不是样式偏好，是踩过的坑：面板内容会随可见性增减（24 项 ↔ 6 项），一旦它参与文档高度，就形成「页面滚动 → 作用域失活 → 面板变矮 → 文档变矮 → scrollTop 被夹回顶部」的自咬回路（实测文档高度 2238 → 816）。详见 `archive/006-vue-auto-scope/docs/TUTORIAL.md` 的「踩坑」一节。

## API 参考

### 业务侧会用到的全部东西

```ts
// @pageelf/vue
createPageelf(options?)            // { onWarn?: (msg: string) => void }
usePageelf()                       // → { registry, scopes, plugin, setActiveScopes() }
AgentPanel                         // 调试面板组件（props: title / policy；事件: @executed；插槽: #compose）
v-tool / v-scope                   // 两个指令

// @pageelf/core
createPolicy(confirm | null)
createRuntime({ registry, policy, llm, ... })
```

### `v-tool` 的值：`ToolOptions | ToolOptions[]`

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `desc` | `string` | 必填 | 给 agent 的说明：这个元素是什么、做什么 |
| `id` | `string` | 自动生成 | 稳定 id；列表项必须显式给 |
| `kind` | `"read" \| "write" \| "danger"` | `write` | 风险等级，fail-closed |
| `action` | `"click" \| "fill" \| "select" \| "press"` | 自动推断 | 覆盖动作类型 |
| `key` | `string` | `Enter` | `press` 按哪个键 |
| `scope` | `string` | 继承 `v-scope` | 作用域 |
| `fidelity` | `"high" \| "auto" \| "low"` | 自动推断 | 显式声明后不再自动定位目标 |
| `target` | `string` | — | 在元素内部查找目标的 CSS 选择器（候选不唯一时消歧） |
| `autoTarget` | `boolean` | `true` | 关掉自动定位 |
| `run` | `(value?) => void` | — | 注入行为（优先级最高） |

### `v-scope` 的值

```ts
type ScopeValue = string | { id: string; label?: string };
```

`label` 是给模型看的区域名（出现在快照元信息里）。

### 快照（`pageelf.registry.snapshot()`）

```ts
{
  actions: ActionView[];   // 此刻暴露的动作：{ id, primitive, description, kind, params, scope, fidelity }
  state: Record<string, unknown>;
  total: number;           // 已声明可用、未裁剪前的总数
  scopes: ScopeInfo[];     // { id, label, total, visible, hasMore, explore[] }
}
```

## 已知限制

- 元素 id 里含 `@` / `:`（如 `approve@order:SO-1001`），不能直接当 OpenAI 的 function name，真接模型前要加一层名字映射。
- `low` 动作只是「出声」（告警 + warning），还不是「可判定」的失败；需要 `verify` 后置条件。
- 没有接真实模型：面板里的 `llm` 是假实现，`runtime.run()` 的完整问答闭环还没在真实模型上跑过。

## 下一步

- 接真实 LLM 跑通「一句话 → 多步操作 → 完成」的闭环
- React 适配器：验一遍 `@pageelf/core` 的缝在第二框架上还成不成立
