# 自动派生（L1）

> 一句话：**不写任何声明，框架也能从 DOM 里认出一批能点的东西。**

到《声明式动作》为止，每个能点的元素都要写一行 `v-tool` / `usePlingTool`。这已经很省事了，但仍然不是零，
而且量级不太划算：

```
声明量 = O(行 × 每个行的动作)
```

一个 42 行的订单列表，按「一行一个 id」写就是 126 个 id。**没人愿意手写这些。**
于是有了最浅的一层接入方式。

## 打开它

```ts
// Vue
import { createPling } from "@plingjs/vue";
const pling = createPling({ derive: true });

// React（默认扫描 document.body；可用 derive.root 收紧范围）
import { createPling } from "@plingjs/react";
const pling = createPling({ derive: { root: document.querySelector("#root")! } });
```

一行。然后页面上**原生可点**的元素就自动变成动作：

```vue
<button type="button" @click="todos.remove(todo.id)">删除</button>
```

```tsx
<button onClick={() => todos.remove(todo.id)} aria-label="删除">×</button>
```

框架自己认出：这是个 `<button>`、文案是「删除」、它在这一行的 `v-record` / `usePlingRecord` 里
→ 登记成 `remove@t4`，说明是 `点击「删除」`。

## 它认什么

| 选择器 | 说明 |
| --- | --- |
| `button` | 主力 |
| `a[href]` | 说明会写成「点击链接「文档」（会跳到链接地址）」 |
| `input[type=submit\|button\|reset]` | 和 `<button>` 等价，`value` 就是文案 |

**刻意不认 `[role="button"]`**：`el.click()` 在 `<div role="button">` 上不报错、也不做事。
一个**静默失效**的动作混进清单，比清单短更糟 —— 模型会以为它做过了。

## id 和说明怎么来

| 从哪来 | 规则 |
| --- | --- |
| 文案 | `aria-label` → `title` → 可见文本 → `value` → `name` / `id`；都没有就跳过（并给一行开发期告警） |
| id 的动词 | 小词表：`删除`→`remove`、`保存`→`save`、`重置`→`reset`…… 都命中不了就用 `click`（`<a>` 用 `link`） |
| 行身份 | 最近的 `v-record` / `usePlingRecord` 元素 → `remove@t4` |
| 说明 | `点击「删除」` —— **只有文案本身** |
| 危险性 | 文案命中 `删除 / 清除 / 清空 / 重置 / …` → `kind: "danger"` |

**为什么不直接把中文文案当 id**：模型侧的 function name 只接受 `[a-zA-Z0-9_-]`，
`删除@t4` 会被转义成一串下划线（`___t4`）—— 等于没名字。
词表猜错不可怕：说明里永远带着原文案，写一行 `v-tool` / `usePlingTool` 就能覆盖。

## 三条让路规则

| 规则 | 怎么写 |
| --- | --- |
| 这个元素我自己声明 | 照常写 `v-tool` / `usePlingTool`。它**只**盖住这个元素，**不牵连子树** |
| 这一块整个别派生 | 在某个祖先上加 `data-pling-ignore` |
| 框架自己的界面 | 浮窗 / 面板已带 `data-pling-ui`，不用管 |

关于第一条要特别说清：**容器上有动作，不代表容器里的东西不是东西**。

```vue
<!-- 列表本身有一个「挪到第几位」的动作，但里面每一行的按钮仍然要被派生 -->
<ul v-tool="reorder">
  <li v-for="todo in todos" :key="todo.id" v-record="todo">
    <button>删除</button>   <!-- → remove@t4 -->
  </li>
</ul>
```

## id 稳定：分配一次就不再变

文案从「全部完成」变成「全部取消」时，**id 不变**，只刷新说明。

理由是模型的世界观：它在某一轮看到了 `complete`，下一轮如果变成 `cancel`，它手上的 id 就失效了
（而它并不会知道为什么）。

## 它是怎么工作的

派生的实现里没有新机制：**它只是替你写了一遍 `v-tool` / `usePlingTool`** —— 扫 DOM、猜语义、伪造出一份
形状完全相同的声明，塞进同一个注册表。下游（快照、折叠、确认闸门、agent 循环、模型）
察觉不到区别，唯一痕迹是描述符上多了 `source: "derived"`。

```
DOM 变化 ──▶ MutationObserver ──▶ 微任务合批 ──▶ sync()
                                                  │
      querySelectorAll(候选) ──▶ 排除规则 ──▶ 猜 id / 说明 ──▶ registry.bind()
                                                  │
                          注册表 ──▶ 快照 ──▶ 折叠 ──▶ 模型清单（带 `derived` 标签）
```

一次完整流程是五步：

1. **起步：先不扫，等到知道范围。** `createPling({ derive: true })` 立刻建出派生器
   （所以 `pling.derived()` 可以无条件调用）。Vue 的扫描范围要等 `app.mount()` 才拿得到；
   React 默认扫描 `document.body`，建议用 `derive.root` 收紧到应用挂载点 ——
   否则 Vite 的错误浮层、别人的挂件也会被算进来。
2. **扫描 + 排除。** 按候选选择器全量 `querySelectorAll`，然后逐个过排除规则：
   元素已从文档移除 / 元素自己被 `v-tool` / `usePlingTool` 登记过 / 落在 `data-pling-ignore`、`data-pling-ui`
   子树里 / 命中你自己的 `skip`。**只认元素自己**声明过，不牵连子树（见上面那条让路规则）。
3. **猜名字、铸 id。** 取文案（`aria-label` → `title` → 可见文本 → `value` → `name`/`id`），
   取动词（词表**首个命中胜**，所以「清空搜索」得到 `clear`），取行身份（沿父链找最近的
   `v-record` / `usePlingRecord`），拼成 `remove@t4`。没有文案就跳过并告警，**不编** `click_2`。
4. **伪造声明、走同一条注册通道。** 造出的描述符和手写的一个形状：`primitive: "click"`、
   `fidelity: "high"`、`source: "derived"`，命中危险词表再补 `kind: "danger"`。
   `run` 里执行的是**真的原生点击**（`el.click()`），不是自造一个 `CustomEvent` ——
   原生 click 的冒泡路径和你手点一模一样，所以 Vue 的 `@click` 一定会被触发。
   可用性也共用同一套闸门：`disabled` / `inert` / `aria-hidden` / `hidden` / `display: none`、
   是否被遮罩盖住、是否在可见区，和显式声明的动作一个待遇。
5. **跟着 DOM 走。** `MutationObserver` 盯着子节点与文本变化，回调里用**微任务**合批
   （一个批次只重扫一次），然后做 diff：消失或被排除的注销掉，还在的**只刷新说明**，
   新出现的才登记。挂载之后页面怎么变，清单就怎么变 —— 打开编辑态出现 `save@t4`、
   关掉就消失，靠的是这一步。
   用微任务而不是 `requestAnimationFrame`：后者要等一帧，于是「点『编辑』→ 保存按钮出现」
   这种事上，派生动作会比显式声明的动作慢一拍。

### 两个记号不写进 DOM

「这个元素被 `v-tool` / `usePlingTool` 声明过」「这个元素是 `v-record` / `usePlingRecord` 的行」是**运行时事实**，
记在进程内的 `WeakSet` / `WeakMap` 里，不写成属性。理由是属性会改变真实渲染结果：
SSR 两端不一致、快照测试炸掉、用户的 CSS 选择器多一个变量。

唯一写进 DOM 的是 `data-pling-derived="remove@t4"`，那是留给人看、给测试断言的记号，
不参与任何判定 —— devtools 里搜 `[data-pling-derived]` 就能一眼看清这次派生认出了什么。

### 一个注册表，两种来源

派生动作和声明动作**共享同一个注册表命名空间**，所以：

- 顺序上显式声明先到（Vue 指令 `mounted` 是同步的；React 的 `usePlingTool` 在 layout effect 里登记，
  都早于 MutationObserver 的微任务），
  同元素撞上就是前者赢；
- 不同元素撞名（两行文案一样又不在 `v-record` / `usePlingRecord` 里）才退到 `_2` / `_3` 兜底 —— 那种 id 不稳，
  是无奈之举，不是设计；
- 模型侧的唯一区分是标签区多一个 `derived`，说明里不掺水（把免责声明塞进每条描述会把
  清单撑长，收益又不大）。

看当前派生了什么：

```ts
const pling = usePling();
pling.derived()?.ids();   // ['remove@t1', 'edit@t1', ...] 按 DOM 顺序
```

## 派生 ≠ 免检

命中危险词表的文案会被标成 `danger`，确认闸门照样拦：

```
- remove(record) (click / danger / derived / always confirms) 点击「删除」
```

派生不该让一个破坏性动作悄悄绕过人工确认 —— 多问一句的代价，远小于静默执行。

模型侧的清单里还有一个 `derived` 标签：**这是猜的，没人背书**。看到它就该多一分谨慎，
人也能一眼分出「这条是开发者说的」还是「这条是框架猜的」。

## 详细配置

```ts
createPling({
  derive: {
    root: document.querySelector("#app"),   // Vue 默认挂载点；React 建议显式指定
    selector: "button, a[href]",            // 换候选集（风险自负）
    danger: false,                          // 关掉「文案命中危险词 → danger」这个启发
    skip: (el) => el.classList.contains("dev-only"),
    observe: false,                         // 只在 sync() 时扫（测试 / 特殊环境）
    onWarn: (message) => console.warn(message),
  },
});
```

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `root` | Vue：`app.mount` 的容器；React：`document.body` | 收紧范围，别让 Vite 错误浮层、别人的挂件进清单 |
| `selector` | `button, a[href], input[type=submit\|button\|reset]` | 候选集 |
| `danger` | 内置词表 | 传 `false` 关掉 |
| `observe` | `true` | 关掉之后只在 `sync()` 时扫 |
| `skip` | —— | 追加的排除规则（在内置规则之后判断） |
| `onWarn` | 与 `createPling` 的 `onWarn` 同一个 | 「没有可读文案」这类开发期提示 |

运行时可以拿到控制器：

```ts
const pling = usePling();
pling.derived()?.ids();    // 当前派生的动作 id（按 DOM 顺序）
pling.derived()?.sync();   // 全量重扫（幂等）
pling.derived()?.stop();   // 停掉监听并注销全部派生动作
```

没写 `derive` 时 `pling.derived()` 是 `null`。

## 什么时候该用它

- 想先**零改动**接进来看看效果（存量项目最省事的起步方式）；
- 页面上一大片「标准按钮」本来就文案即语义（保存 / 取消 / 删除 / 搜索）；
- 有 `v-record` / `usePlingRecord` 的列表行：派生出来的 id 直接带行身份，和手写的一个形状。

## 什么时候还是得手写 `v-tool` / `usePlingTool`

- **输入类不派生**（`<input>` / `<textarea>` / `<select>`）：它们不是「点一下」，而是
  `fill` / `select` 原语，还得回答「填什么」—— 那是语义；
- 说明里要讲清代价或前置条件（「不可逆」「已完成的条数为 0 时不可用」）；
- **语义动作**：`reorder { item, position }`（把某条挪到第几位）—— DOM 上看不见这句话；
- 文案里带会变的数字（`清除已完成（2）`），或会误伤危险词表（`清空搜索` 命中「清空」）。

## 已知限制

- 只派生「点一下」，输入类不派生；
- 只有原生元素，`[role=button]` 与组件库的假按钮不派生；
- 说明比手写的薄（`点击「删除」` vs `删除待办「给猫买猫粮」（不可逆）`））；
- 危险词表会误伤（`清空搜索`）；
- 徽标数字会进说明（`全部 6`）；
- 进入 open shadow root；iframe 里的元素在各自动 document 内派生，不跨 document 自动合并；
- 当前**默认关**，要显式 `derive: true`。

案例：[`cases/020-vue-todo-derived`](https://github.com/)（Vue，019 的 5 个 `v-tool` 删掉，能力一个不少）、
[`cases/057-react-todo-derived`](https://github.com/)（React，只保留输入框声明，按钮全部派生）。
