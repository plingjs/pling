# 弹窗层叠：底层动作为何不可用

> 前置：010 已经跑通「业务 + 状态暴露 + agent 闭环」（状态暴露的细节见
> `cases/010-vue-order-admin-state/docs/TUTORIAL.md`，本案例的业务代码就是它）。
> 这一版只解决一个问题：**页面上盖了一层东西时，agent 还能不能乱点**。

## 介绍

真实页面里到处都是「盖住」：编辑弹窗、抽屉、下拉菜单、确认框、加载遮罩。
它们对人有明确的含义 —— 弹窗开着的时候，你**不会**去点底下的「删除」按钮：点不到，也不该点。

框架在 015 之前的表现是反的：

- 遮罩下的按钮**几何上还在视口里**，所以可见性判定认为它「可见」，于是照旧进动作清单；
- 模型看到 `approve@order:SO-1001` 还在，就调用了；框架用 `element.click()` 直接派发事件，
  于是**它真的生效了** —— 而人如果去点，点到的是遮罩。这就是「agent 做到了人做不到的事」，
  在企业里是事故，不是能力。
- 反过来，如果只是把它从清单里拿掉，模型又会说「这个页面没有这个功能」（009 实测过：
  动作一消失它就否认功能存在）。

015 的解法分两层，都落在框架里：

| 层 | 判据 | 业务要做的事 |
| --- | --- | --- |
| 语义信号 | 祖先 `inert` / `aria-hidden="true"` / `hidden` | 弹窗打开时给背景加这两个属性（**一行绑定**，真实 UI 库本来就这么干） |
| 几何信号 | 命中测试：元素中心点「点下去会点到谁」 | 什么都不用做（浏览器里自动生效） |

两者都是「不可用 + 原因」的一种：动作从清单里消失，但会进快照的 `unavailable`，
带着「被谁挡住 / 被什么禁用」，模型据此知道下一步该做什么（先关弹窗、先取消）。

## 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-015-vue-order-admin-overlay dev     # 打开 /demo/
pnpm --filter @plingjs/case-015-vue-order-admin-overlay test    # 42 个用例
```

业务侧的全部改动只有两处（都在 `src/components/OrderAdmin.vue`）：

```vue
<!-- ① 弹窗打开时，给背景加 inert + aria-hidden -->
<section class="admin" :inert="editing ? true : undefined" :aria-hidden="editing ? 'true' : undefined">
  ...原来的页面原封不动...
</section>

<!-- ② 弹窗自己照常写 v-tool（它在 inert 子树之外，所以照常可用） -->
<EditDialog :order="editing" @save="saveEdit" @cancel="cancelEdit" />
```

`src/components/EditDialog.vue` 里就是普通写法：

```vue
<button @click="emit('save', note)" v-tool="{ id: 'dialog_save', desc: `保存 ${order.id} 的修改并关闭弹窗` }">保存</button>
```

打开弹窗，看演示控制台里「存在但不可用」那行读数：底下的行内动作、连顶部的搜索 / 筛选 / 排序，全部变成
「存在但不可用」，原因是「元素在 inert 子树里，被 `<section.admin>` 禁用」。

页面这一版的接线只剩一个标签（`demo/App.vue`）：

```vue
<OrderAdmin />
<DemoConsole v-model:gate-enabled="gateEnabled" />   <!-- 讲课用的读数，删掉不影响业务 -->
<AgentDock
  title="让 agent 操作这个页面"
  :quick="tasks.map((task) => task.label)"
  :llm="llm"
  :config="config"
  :gate="() => gateEnabled"
  @event="onEvent"
/>
```

`DemoConsole.vue` 里是「模型此刻看到的状态」「存在但不可用的动作」「业务自己的审计日志」——
**演示脚手架**，不是产品界面也不是业务代码。浮窗（`<AgentDock>`）里两个页签：
**对话**（默认，只说人话：执行中是一个「正在执行…」的指示，不刷动作流水）与
**最近操作**（框架从会话事件流里读出来的账本，一次一行：动作 id / 开发者写的说明 /
模型填的参数 / 成功 / 失败 / 已拦截）。
两边看到的是同一批动作：浮窗那份是**框架视角**，`DemoConsole` 里的审计是**业务视角**
（`recordActivity`，要上报 / 落库就接这里）。

演示模式是**脚本模型**（replay）驱动的，所以它读不懂语义、只能做替换：
你在这句话里给的订单号和备注文本会被替换进脚本（`demo/replay-args.ts`，有单测盯着）。
节奏在 `demo/pacing.ts` 里：脚本模型每次调用前停 600 ms（跨轮的「思考时间」，
真模型不用这一步），两步动作之间至少隔 500 ms（交给**框架**的
`LoopOptions.minActionIntervalMs` / `VITE_AGENT_MIN_ACTION_INTERVAL_MS`）——
否则弹窗唰地开完又关掉，人根本看不清。测试把这两个数调成 0，同一条路径瞬间跑完。

## 详细功能

### 1. 语义信号：`inert` / `aria-hidden`（不依赖布局）

真实 UI 库打开模态时就是给背景加这两个标记（Element Plus、Ant Design 都这么做，
它们是给屏幕阅读器和 Tab 键用的 —— 顺带也给了 agent 一个**准确**信号）。

好处是判定完全不需要布局：jsdom、Safari 的老版本、`<dialog>` 之外的自己实现的弹窗，一样成立。
所以 `test/overlay.test.ts` 能在没有真实排版的环境里把「弹窗打开 → 底层动作消失且原因可读」钉成回归。

### 2. 几何信号：命中测试（布局存在时更准）

`packages/vue/src/scope.ts` 的 `coverOf(el)` 拿元素**中心点**做 `document.elementFromPoint`：

- 命中的是自己 / 自己的后代（按钮里套着 `<span>`）/ 自己的祖先（自定义组件根元素套着原生元素）→ 没被盖住；
- 命中别的元素 → 被盖住了，返回那个元素，用来写原因；
- **判不了就不判**：没有布局能力（jsdom）、元素尺寸为 0、中心点不在视口内 —— 都返回 `null`。
  宁可不说，也不能把满屏动作都误判成不可用。

它在可用性判定链的最后一步（`packages/vue/src/directive.ts`）：

```
元素本身（已挂载 / 未 disabled / 未被 inert·aria-hidden·hidden 覆盖 / 不是 display:none）
  → 自动定位到的目标元素
  → 被谁盖住（命中测试）
  → 开发者用 v-tool 的 available 声明的前置条件
```

任何一层不通过，动作就带着那一层的原因不可用。

### 3. 不可用的动作去哪了：`unavailable`（同形状只留一条）

快照里除了 `actions`，多了一段 `unavailable`：

```json
[
  { "id": "approve@order:SO-1042", "description": "审批通过订单 SO-1042",
    "reason": "元素在 inert 子树里，被 <section.admin>禁用" },
  { "id": "pling_reveal_orders", "description": "把页面滚动到「订单列表」区域…",
    "reason": "「订单列表」区域当前已经在视口内，不用滚动" }
]
```

两个刻意的设计：

- **同形状只留一条**：42 行列表被遮罩盖住时是 126 个动作、126 条一模一样的原因。
  只留一个代表（`approve@order:SO-1042`）+ 总数 `unavailableTotal`，模型照样知道「这一**类**
  动作用不了，因为弹窗开着」。提示层再按形状折叠一次，最终只占几行 token。
- **框架自己的探索动作也有原因**：`pling_reveal_*` 的「区域已经在视口内，不用滚动」
  其实是有效信息（告诉模型「这里你已经看全了」）。

### 4. 活动层：弹窗自己的动作照常可用

不需要新概念 —— 弹窗里的按钮不在 `inert` 子树里，命中测试命中的也是它自己，所以它天然可用。
「当前活动层是弹窗」这件事，是**从「谁没有被盖住」推出来的**，不需要开发者再声明一次。

### 5. 端到端：agent 在弹窗里干活

`test/overlay.test.ts` 里有一段完整流程（脚本模型驱动，业务 DOM 真的变了）：

```
用户：把 SO-1002 的备注改成「重要客户，优先处理」
agent：edit@order:SO-1002                 → 弹窗打开
agent：dialog_note{text:…} + dialog_save  → 备注写进列表，弹窗关闭
agent：备注已改好。
```

第二轮的系统消息里（同一份 `renderPageContext` 产物）会出现：

```
## 存在但现在不可用的动作
它们**存在**，只是此刻用不了 —— 不要因为它们不在上面的清单里就说「页面没有这个功能」。
先按原因把条件满足（先选中一行 / 先清空筛选 / 先关掉弹窗），它们就会回到清单里。
- approve@order:SO-1042：元素在 inert 子树里，被 <section.admin>禁用（审批通过订单 SO-1042）
（同类的还有 125 个没有列出）
```

同一段测试还钉了反面：模型在弹窗开着时硬调 `approve@order:SO-1001`，
拿到的是 `ACTION_UNAVAILABLE` + 原因，**业务毫发无损**（那一行还是「待审批」）。

## API 参考

| 用法 | 说明 |
| --- | --- |
| 背景加 `:inert` / `:aria-hidden` | 弹窗打开时的标准做法；框架据此判定底层动作不可用（也可以是 `<dialog>` 的 `showModal()`，它自带 inert 语义） |
| `v-tool="{ available: () => boolean \| string \| undefined }"` | 业务前置条件；返回字符串 = 不可用 + 原因（见案例 014/015 的 `available` 用法） |
| `pling.scopes.coverOf(el): Element \| null` | 命中测试：谁盖住了它（判不了返回 `null`） |
| `createPling(undefined, { scopes: { hitTest } })` | 注入命中测试：没有 `elementFromPoint` 的环境 / 测试；**注入了就等于声明「这里有布局」** |
| `registry.snapshot().unavailable` / `.unavailableTotal` | 存在但此刻不可用的动作（同形状只留一条）与完整数量 |
| `usePling().scopes.isVisible(el)` | 是否落在容器可视区（015 用它做界面高亮，框架不依赖它） |

## 已知限制

- **`position: fixed` 的悬浮层 / 自己画的遮罩**：几何上会被命中测试抓出来（判成被盖住），
  但**没有原因可读** —— 原因只能是「被 `<div.backdrop>`盖住」。想给模型一句人话，
  就用语义信号（`inert` / `aria-hidden`）或 `available` 声明。
- **`pointer-events: none` 的遮罩**：命中测试会**穿过**它（浏览器语义如此），所以判成「可操作」。
  这正是对的：`pointer-events: none` 的元素本来就不拦鼠标 —— 除非你确实想拦，那就别关掉它。
- **跨 iframe / shadow DOM**：不在这一版的判定范围内。
- **没有布局的环境（jsdom）**：几何信号整个不生效，只有语义信号。测试要在这种环境里覆盖层叠，
  就用假 `hitTest` 注入（`test/obstruction.test.ts` 里两种都有）。
- **框架仍然不会「替你把弹窗关掉」**：它只是如实告诉模型「现在点不到，因为弹窗开着」。
  关弹窗要模型自己去做（`dialog_cancel` 就在清单里）。
