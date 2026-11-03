# 内联会话与智能动作入口

默认的 `<AgentDock>` 是右下角浮窗，适合大多数网站。企业工作台、CRM、订单台往往希望 agent 直接成为页面的一列，同时保留业务自己的按钮和布局。

Pling 用三个很小的能力支持这种形态：

- `<AgentInline>`：参与页面布局的共享会话；
- `<AgentDock layout="sidebar">`：贴在视口边缘、不占业务网格的共享会话；
- `v-task` / `pling.ask()`：给人使用的任务入口。

## 先分清工具和入口

| 声明 | 面向谁 | 模型能看到吗 |
| --- | --- | --- |
| `v-tool` | agent 可以操作这个元素 | 能，成为 action |
| `v-task` / `pling.ask()` | 人从这里把任务交给 agent | **不能**，不登记 action |

智能动作按钮不是工具。它的作用只是把一句自然语言送进共享会话。如果把它声明成 `v-tool`，模型会看到“点击后给自己发一句话”的工具，既浪费 token，也可能递归调用。

## 最小示例

```vue
<script setup lang="ts">
import { AgentInline } from "@plingjs/vue";
</script>

<template>
  <main class="workbench">
    <section class="orders">
      <button v-task="'Summarize the pending orders'">Summarize</button>
      <button v-task="{ prompt: 'Triage the queue by risk' }">Triage risk</button>
    </section>

    <aside class="assistant">
      <AgentInline title="Order copilot" />
    </aside>
  </main>
</template>
```

业务组件不需要 store，也不需要重写业务函数。任务入口只负责发送 prompt。

## `v-task`

```vue
<button v-task="'Summarize the queue'">Summarize</button>

<button
  v-task="{
    prompt: `Explain order ${order.id}`,
    disabled: order.status === 'Approved',
    surface: 'inline'
  }"
>
  Explain risk
</button>
```

行为：

1. 点击时把 prompt 送到共享会话；
2. 不进入工具快照；
3. 不会被 L1 自动派生误认成普通按钮；
4. 不改变业务按钮的布局和行为。

## `pling.ask()`

```ts
const pling = usePling();

function explain(order: Order): void {
  void pling.ask(`Explain the risk in order ${order.id}`);
}
```

`pling.ask()` 与 `v-task` 走同一条路由、同一段历史。适合自定义组件、表格行、菜单、命令面板等无法直接写指令的位置。

它返回 `Promise<void>`，没有挂载会话时显式失败：

```ts
await pling.ask("Review this order"); // 拒绝：PLING_TASK_SURFACE_MISSING
```

## `<AgentInline>` 与 `<AgentDock>` 的关系

```text
AgentDock
  ├─ dock / sidebar placement / launcher / z-index
  └─ AgentInline
       └─ runtime / chat / activity / approvals
```

- `<AgentDock>` 只负责浮窗外壳；
- `<AgentInline>` 是真正的会话；
- 两者不复制 runtime，也不各自维护一套历史。

`<AgentInline>` 没有 `position: fixed`、没有 `z-index`、没有悬浮按钮、没有遮罩。宽度由父容器决定，高度可以用 CSS 变量控制：

```css
.assistant .embedded-agent {
  --pling-inline-height: calc(100vh - 160px);
}
```

## 侧边栏：不想改页面网格时

如果业务列已经排满，或者页面由多个团队维护、不方便为 agent 长期让出一列，可以把同一个
`<AgentDock>` 放到视口边缘：

```vue
<AgentDock
  layout="sidebar"
  side="right"
  launcher-label="Ask the copilot"
  title="Order copilot"
  placeholder="Ask about this page…"
/>
```

行为：

- 展开时贴住左侧或右侧，占满可用高度；
- 收起时默认在右下 / 左下留下水平入口（`launcherPlacement="bottom"`），会话历史仍在；
  需要旧版视口中线竖排标签时设为 `center`，文案用 `launcherLabel` 或 `ui.messages` 定制；
- 不创建遮罩，也不自动挤压页面；
- 宽度用 `--pling-sidebar-width` 覆盖，默认 `min(420px, 100vw)`；
- 视口不超过 `720px` 时自动退化为浮层，避免整屏被占满。

```css
.order-sidebar {
  --pling-sidebar-width: min(440px, 100vw);
}
```

需要真正占一列时仍用 `<AgentInline>`；不要用 body padding 模拟 sidebar push。

## 多入口，一个会话

页面有多个智能动作时，仍然只挂载一个 `<AgentInline>`：

```vue
<button v-task="'Summarize queue'">Summarize</button>
<button v-task="`Explain ${order.id}`">Explain</button>
<button @click="pling.ask('Review the highest-risk order')">Review</button>

<AgentInline />
```

第二次提问时，模型仍然能看到第一次的问答历史。危险动作的确认、人工接力和最近操作也都出现在同一个会话里。

## 默认值选择

| 场景 | 推荐 |
| --- | --- |
| 普通网站、只需要一个问答入口 | `<AgentDock />` |
| 页面排满、需要随时可用的侧边助手 | `<AgentDock layout="sidebar" />` |
| 企业工作台、要占一列 | `<AgentInline />` |
| 页面里有很多“智能动作”按钮 | `v-task` + 单个共享会话 |
| 自定义组件里主动发起任务 | `pling.ask()` |

先保持一个共享会话。只有明确需要多个独立会话时，才使用命名 surface；否则用户会在多个历史、多个确认框之间迷路。

## 进一步阅读

- API：[内置会话组件与任务入口](/reference/inline)
- 可运行案例：`cases/072-vue-inline-smart-actions`、`cases/073-vue-agent-sidebar`
