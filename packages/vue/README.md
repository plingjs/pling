# @pageelf/vue

pageelf 的 **Vue 适配器**。职责是把 Vue 的「挂载 / 卸载 / 响应式 / 元素 ref」翻译成 `@pageelf/core` 的 `Binding` / `StateExposure`。

| 模块 | 职责 |
| --- | --- |
| `directive.ts` | `createPageelf()` / `usePageelf()` / `v-tool` / `v-scope` |
| `scope.ts` | 作用域与可见性：容器声明、IntersectionObserver 自动裁剪、探索动作、**层叠命中测试**（`coverOf`） |
| `target.ts` | 动作目标解析（内层原生元素自动定位 / `target` 消歧 / 注册期告警） |
| `state.ts` | `useAgentState()`：一行声明状态暴露（只读视图，随组件 / effectScope 注销） |
| `record.ts` | `v-record` 的取值归一化（`{ data, id, label, fields }`）：一行数据 → 快照里的「记录」 |
| `dom.ts` | 框架无关的 DOM 原语执行 + **元素可用性判定**（`disabled` / `display:none` / 祖先 `inert`·`aria-hidden`·`hidden`，都带原因）+ `describeElement` |
| `adapter.ts` | **遗留**（001 时代）：已收敛成主路径之上的**兼容薄壳**（同一个 `PAGEELF_KEY`，旧的双注入 key 坑消失）；新代码用 `v-tool` / `useAgentState` |
| `components/AgentPanel.vue` | 通用调试面板：动作 / 区域裁剪 / **模型看到的页面状态**（`stateViews`，含开发者写的说明） |
| `components/AgentChat.vue` | 问答入口（渲染 `@pageelf/agent` 的事件流 + 确认闸门，纯展示） |
| `components/AgentDock.vue` | **自接线的悬浮入口**：注册表 / 会话 / 事件流 / 闸门 / 水位 / 浮层都在里面；面板里两个页签（**对话** / **最近操作**）—— 页面里一个标签接完 |

```ts
import { createPageelf, usePageelf, useAgentState, AgentPanel } from "@pageelf/vue";

const pageelf = createPageelf({ onWarn: myLogger.warn });
app.use(pageelf.plugin);
```

## 一个标签接完：`<AgentDock />`

```vue
<script setup lang="ts">
import { AgentDock } from "@pageelf/vue";
</script>

<template>
  <TodoApp />
  <AgentDock :quick="['把「给猫买猫粮」标记为完成']" />
</template>
```

它会自己去拿：页面能力（`usePageelf()`）、模型配置（应用级 `createPageelf({ agent })` 或
`.env.local` 的 `VITE_AGENT_*`）、会话与事件流、确认面板、上下文水位、悬浮按钮与抽屉。
**确认策略在动作声明里**（`v-tool` 的 `kind` / `confirm`），面板上不放开关。
读 `.env.local` 的是 `src/env.ts` 的 `readViteEnv()`：那个表达式必须保持 `import.meta.env` 的**字面写法**
（Vite 按编译后的源码文本决定要不要注入 env），别重构成 `const meta = import.meta; meta.env` ——
`test/env.test.ts` 守着这条约束。
三档用法随需要停在哪一档都行：

1. 零配置：`<AgentDock />` + `.env.local`；
2. 显式：`createPageelf({ agent: { config, llm, gate } })` 或组件上 `:config` / `:gate`；
3. 自己来：`<AgentChat>`（纯展示）+ `createAgentRuntime()`（`@pageelf/agent`）。

`gate` 只是**确认通道**的开关（返回 `false` 时所有动作直接执行，危险动作也不问），
默认开着；「要不要问」是动作声明的事。要接自己的审批流就传 `policy`。

### 面板里的两个页签

界面的默认形态是**右下角一个悬浮按钮，点开是个浮窗**（`position: fixed`，不参与文档流 ——
参与文档高度会跟可见性裁剪形成「滚动 → 内容变矮 → scrollTop 被夹回」的自咬回路）。
浮窗里两个页签：

- **对话**（默认）—— 聊天记录、输入框、确认闸门都在这里；
- **最近操作** —— 从**会话事件流**里读出来的动作清单：一次动作一行，成功 / 失败（带错误码）/ 被拦截，
  外加**步数徽标**（有失败标红）。

「最近操作」是**框架自己就会给的**：`tool_call` 配 `tool_result`、`blocked` 就是拦截 ——
业务不需要再接一根线。业务自己的审计日志仍然归业务（想要业务视角的落库 / 上报，
接 `<AgentDock @event>` 或直接用 `createAgentRuntime()`，见 014 / 015 的 `recordActivity`）。
两边看到的是同一批动作，只是各记各的。

## 元素级声明：`v-tool`

两种写法：最常见的场景（元素本来就有 `@click` / `v-model`）只写一句说明；
需要稳定 id、风险等级、注入行为时用对象。

```vue
<button v-tool="'删除这条待办（不可逆）'">删除</button>

<button
  @click="remove(todo.id)"
  v-tool="{ id: `remove@${todo.id}`, kind: 'danger', desc: `删除待办「${todo.text}」（不可逆）` }"
>删除</button>
```

说明（`desc`）是模型唯一能看懂的东西：漏写会在注册期告警（模型不会去用一个看不懂的动作）。
可见性 / 作用域裁剪只影响「此刻暴不暴露」，**未写 `v-tool` 的元素永远不兜底**。

### 确认策略：`kind` 兜底，`confirm` 覆盖

两个字段解析成一个 `approval`（`resolveApproval`），policy 只认它：

| 声明 | `approval` | 说明 |
| --- | --- | --- |
| 不写（默认） | 看 `kind` | `read` / `write` → **不问**；`danger` → 每次都问 |
| `kind: 'danger'` | `ask-always` | 破坏性、不可逆的动作 |
| `confirm: true` | `ask` | 要问（写操作、读操作都能标，比如「导出全量数据」） |
| `confirm: 'always'` | `ask-always` | 每次都问，且不给「总是允许」 |
| `confirm: false` | `none` | 显式担保不问（默认本来就不问，一般用不上） |

```vue
<!-- 勾选、进编辑态、筛选：高频且无害 —— 默认就不问，什么都不用写 -->
<input type="checkbox" @change="onToggle" v-tool="{ id: `toggle@${todo.id}`, desc: '标记完成' }" />

<!-- 删除：不可逆 —— 每次都要人点头 -->
<button @click="remove(todo.id)" v-tool="{ id: `remove@${todo.id}`, kind: 'danger', desc: '删除这条' }" />
```

`confirm: false` 用在 `danger` 上也合法（开发者的担保），但注册期会告警：
这条太容易是复制粘贴留下的，出了问题没人查得到。

「不写」那一档的默认值可配：`.env.local` 的 `VITE_AGENT_DEFAULT_APPROVAL=danger`（默认，只有 danger 问）
或 `=kind`（保守：`write` 也要问，答过「总是允许」后本会话同形状不再问）。它在**声明期**落到注册表上
（`createPageelf` 读应用级配置，`<AgentDock :config>` 更近一层会再落一次），改的是快照里每个动作的 `approval`。
`confirm` 永远优先，`danger` 永远每次都问。

状态暴露：只挑「对 agent 有意义的那几个值」，不要倒整个 store（见 `docs/STATE-01.md`）。

## 行级声明：`v-record`（让 agent 读得到「行」）

动作是**元素级**的：42 行列表就是 126 个行内动作 id，只能靠可见性截断，
而且模型只知道「能删 SO-1001」，不知道这一行金额多少、状态是什么。
`v-record` 把 `v-for` 的那一行变成**读得到**的记录 —— 业务侧只有一行：

```vue
<tr v-for="order in orders" :key="order.id" v-record="order">
<!-- id 取 order.id（没有就找 order.key），其余字段整行读进去 -->

<tr v-record="{ data: order, id: order.code, label: `订单 ${order.code}`,
                fields: { 客户: order.customer, 金额: order.amount } }">
<!-- 显式主键 / 一句说明 / 只暴露这几个字段 -->
```

模型上下文里会多一段「这一页的行数据（共 42 条，此处列出 20 条）」，并明说
「行内动作 id 里 `:` 后面那一截就是这些行的 id」—— 读（字段）与写（行内动作）因此对称。

几点刻意的设计：

- **只有声明，没有 DOM 兜底**：猜字段错了没有报错、只有幻觉（金额读成「¥3,200.00」、
  状态与备注串行），还会把不该给模型看的字段读出去。动作不兜底是原则，数据更不该兜底。
- **字段实时读**：登记的是引用，快照组装时才取值。数据变了模型就看到新值，
  42 行也不会因为一次改动就重新登记。顺带 `unref` 一层 —— Vue 的 `ref` 套在普通对象里
  不会自动解包，否则喂给模型的是 `{ __v_isRef: true, … }`。
- **有界 + 报数**：每行最多 12 个键 / 120 字，整段默认最多 30 条（`recordLimits`），
  裁掉的部分说「还有 N 条没有列出」。
- **和 `v-scope` 同一条裁剪链**：列表滚出视口，这一行的数据也不进上下文。

它是**读**：不产生任何可执行动作。

### 此刻不能用？把原因写进去：`available`

元素在、但业务上前提没满足时，用 `available` 声明。返回字符串 = 不可用 + 原因；
返回 `false` = 不可用（说「前置条件不满足」）；`true` / 不写 = 可用。

```vue
<!-- 没勾选任何订单时，这个动作不该出现在模型的可操作清单里 —— 但也不能假装它不存在 -->
<button
  @click="approveSelected()"
  v-tool="{
    id: 'approve_selected',
    desc: '审批选中的订单',
    available: () => (selected.value.length ? true : '先选中至少一条订单'),
  }"
>批量审批</button>
```

原因会出现在两处：快照的 `unavailable` 段（模型看得到「存在 + 为什么」），
以及执行时的 `ACTION_UNAVAILABLE` 错误里。框架自己看出来的原因（`disabled` / `display: none` /
已从页面移除）也走同一条路。

### 遮罩与弹窗（层叠）：弹窗开着时，底下的动作点不到

以前这是框架的一个真 bug：遮罩下的按钮几何上还在视口里 → 判成「可操作」→ 模型调用它时
框架走的是 `element.click()`（合成事件，绕过命中测试）→ **真的生效了**，而人点同一处只会点到遮罩。

现在两层判据，都不用写业务逻辑：

```vue
<!-- ① 弹窗打开时给背景加 inert + aria-hidden（真实 UI 库本来就这么做）→ 语义信号，不依赖布局 -->
<section class="admin" :inert="editing ? true : undefined" :aria-hidden="editing ? 'true' : undefined">
  ...原页面...
</section>
<EditDialog :order="editing" @save="saveEdit" @cancel="cancelEdit" />

<!-- ② 弹窗自己的元素照常写 v-tool —— 它没被盖住，所以照常可用（这就是「活动层」） -->
```

判据②是几何的：元素中心点做命中测试（`scopes.coverOf`，默认 `document.elementFromPoint`），
命中的不是自己 / 后代 / 祖先就算被盖住。**判不了就不判**（没有布局能力、尺寸为 0、中心在视口外），
宁可不说，也不能把满屏动作误判成不可用。没有 `elementFromPoint` 的环境用
`createPageelf(undefined, { scopes: { hitTest } })` 注入。

```ts
// 组件里一行：模型每轮都会看到这几个值
useAgentState("list", () => ({ status: status.value, shown: rows.value.length, total: total.value }), {
  description: "列表当前的筛选与条数",
});
```

`AgentPanel` 不认识任何业务：业务用它的事件与插槽接入。

```vue
<AgentPanel @executed="(e) => audit(e)">
  <template #compose="{ execute, snapshot }">
    <button @click="execute('some_action')">业务自定义组合</button>
  </template>
</AgentPanel>
```

运行：`pnpm --filter @pageelf/vue test`
