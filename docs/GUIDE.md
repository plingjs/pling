# Pling 综合教程（迁移期）· 以 Todo 为例

> 这是一份按 Vue 3 + Todo 组织的迁移期综合指南。新的公开教程正文以 `content/tutorial/` 为源、由 `website/` 发布；这里暂时保留较完整的交叉主题说明，不再作为公开文档的唯一真相。
> 所有例子都来自同一个可运行的业务：**完整版 Todo**（`cases/017-vue-todo-records`，纯 Vue + 本地 state）。
> 框架 API 发生变化时，在迁移完成前仍需核对本文的相关说明；迁移完成后应退役本文，避免维护两份公开教程。

**怎么读**：
- 第一次接触：按顺序读 1 → 2 → 3，然后跑起来（第 2.1 节有命令）。
- 只想查 API：第 3 章（v-tool）、第 5 章（v-record）、第 6 章（useAgentState / useAgentStoreState）、第 9 章（配置全表）。
- 想知道「为什么这么设计」：第 11 章（原理）+ 第 12 章（反模式）。

---

## 1. 30 秒认识 Pling

**一句话**：让 agent 像人一样操作你**已经写好**的网页 —— 你只负责声明「哪些元素能操作、这些行数据是什么、页面此刻什么状态」，剩下的（模型循环、上下文组装、权限、事件流、界面）框架给你。

```
                你在业务代码里写                      框架负责
        ┌──────────────────────────────┐   ┌──────────────────────────────┐
        │ v-tool      这个按钮能干什么 │   │ 快照（模型此刻的世界观）      │
        │ v-record    这一行数据是什么 │──▶│ 会话循环（多轮 + 工具调用）   │
        │ v-scope     这块区域是什么   │   │ 执行流水线（权限/可用性/原语）│
        │ useAgentState 页面此刻怎样   │   │ 事件流（对话 + 运行）         │
        └──────────────────────────────┘   └──────────────────────────────┘
                       ▲                                  │
                       └──── 模型只能看见「声明过的」 ◀─────┘
```

三个词：

| 词 | 是什么 | 你写什么 |
| --- | --- | --- |
| **声明** | 把页面翻译成模型能懂的能力 | `v-tool` / `v-record` / `v-scope` / `useAgentState` / `useAgentStoreState` |
| **快照** | 「此刻」页面有哪些动作（同类行内动作自动折叠成模板）、哪些行数据、什么状态 | 不用写，框架从声明组装（`registry.snapshot()`） |
| **会话** | 一句话 → 多轮模型调用 → 动作执行 → 结果回读 | 一个 `<AgentDock />` 标签 |

**一条不可动摇的边界：未注册，不兜底。** 没有 `v-tool` 的元素模型点不到，没有 `v-record` 的行模型读不到，
框架不会「猜」一个选择器去点、也不会从 DOM 里猜字段。猜错的代价不是失败，而是**幻觉**（动作猜错是点不动，
数据猜错是回答错）。所以规则是：**想让 agent 能用，就声明；没声明，它会如实说「这个页面没有这个功能」。**

---

## 2. 最小接入（5 分钟跑起来）

### 2.1 三步跑通

```bash
# ① 装依赖（本仓库是 pnpm workspace：框架在 packages/，业务案例在 cases/）
pnpm install

# ② 起一个现成的案例（就是本教程的例子）
pnpm --filter @plingjs/case-017-vue-todo-records dev     # 打开 /demo/
```

```ts
// ③ 应用入口：两行接线（demo/main.ts）
import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

const pling = createPling();            // 建实例：注册表 + 作用域 + 插件
createApp(App).use(pling.plugin).mount("#app");   // 装到应用上
```

页面里加一个标签：

```vue
<!-- 一个标签接完：入口、会话、事件流、确认、限额水位都在它里面 -->
<AgentDock title="Todo 助手" :quick="['把优先级最高的一件事标记完成']" />
```

### 2.2 模型配置放 `.env.local`

```bash
# 任何 OpenAI 兼容的 /chat/completions 服务都能用
VITE_AGENT_BASE_URL=https://api.example.com/v1
VITE_AGENT_MODEL=chat-model
VITE_AGENT_API_KEY=replace-with-a-development-key
```

不填也能起来，但面板会**直接告诉你缺什么**（`runtime.readiness.hint`），而不是丢一个看不懂的 401。
`VITE_` 前缀表示这些值会进入浏览器构建产物，密钥仅可用于本地开发；不要把生产凭证写进 `.env.local` 后打包发布。Vite 开发代理（`VITE_AGENT_PROXY_TARGET`）只能解决 CORS，不会隐藏或注入上游密钥。生产环境应通过服务端网关持有模型凭证。

### 2.3 给第一个按钮写声明

```vue
<!-- 017 的 TodoToolbar.vue 里那一版还写了 confirm: true（它一次改整张列表，值得问一句，见 §8） -->
<button @click="todos.toggleAll()" v-tool="{ id: 'toggle_all', desc: '把所有待办标记为已完成' }">
  全部完成
</button>
```

刷新页面 → 点右下角浮窗 → 说「把所有待办标记完成」。模型看到的动作清单里就有这一条，点它 = 真的点了这个按钮。

### 2.4 跑起来之后看什么

| 位置 | 看什么 | 说明 |
| --- | --- | --- |
| 右下角浮窗 | **对话** 页签 | 问答入口（`<AgentDock>` 的默认页签） |
| 浮窗 → **运行** 顶部 | 模型名 / 上下文水位（`上下文 320 / 8192（5734 起压缩）`） | 诊断读数；悬停能看到完整的限额说明。对话页不占空间 |
| 浮窗 → **个人设置** | 记忆开关、用户自写的长期信息与自定义 Skill | 本机 `localStorage`；只有启用项会进入模型上下文 |
| 浮窗 | **运行** 页签 | 框架从**会话事件流**读出来的每步结果（成功 / 失败 / 被拦截） |
| 业务侧 | `@event` 回调 | 你自己的审计 / 上报（要落库就接这里） |
| 调试用 | `<AgentPanel />` 或 `<DemoConsole />` | 把「模型此刻看到的快照」渲染成人能看的东西（**上线时删掉**） |

### 2.5 三个最常见的坑

| 现象 | 原因 |
| --- | --- |
| 提示 `Failed to resolve directive: tool` | 忘了 `app.use(pling.plugin)`（此时页面照常能用，但 agent 一个动作都看不到） |
| 面板说「没有配置模型地址」 | `.env.local` 没建 / 改动后没重启 dev server |
| 模型返回 401 / 403 / 404 | 错误文本会直接提示查 API key / 会话、网关来源与权限、`baseUrl` 与模型名；网络失败会提示 CORS 与同源代理 |
| 模型说「这个页面没有这个功能」 | 那个元素没有 `v-tool` —— 这不是 bug，是「未注册不兜底」 |

---

## 3. `v-tool`：让模型「能点」

### 3.1 字段全表

```ts
v-tool="{
  desc: '……',          // 必填。模型唯一能看懂的东西：这个元素是什么、点了会怎样
  id: 'remove@t4',      // 稳定 id。列表项**必须显式写**（模型按它指人，也按它回读结果）
  kind: 'danger',       // read | write | danger（默认 write，fail-closed）
  confirm: true,        // 覆盖确认策略：true 要问 / false 担保不问 / 'always' 每次都问
  action: 'fill',       // 覆盖动作类型推断：click | fill | select | press | hover
  key: 'Enter',         // action: 'press' 时按哪个键（默认 Enter）
  scope: 'orders',      // 覆盖作用域（默认继承最近 v-scope）
  fidelity: 'high',     // 覆盖保真度（显式声明后不再自动定位内层目标）
  target: '.x-btn',     // 在声明元素内部找真正要点的那个元素（选择器）
  autoTarget: false,    // 关掉「自动定位内层唯一原生元素」
  available: () => '先选中至少一条',   // 业务前置条件：false 不可用 / 字符串 = 原因
  handoff: { reason: '请本人输入验证码',
             expect: { desc: '导出结果已生成', check: () => exported.value !== null } },
                                       // 人工接力（见 3.14）：这一步由人做，不执行 run / 不再叠加 confirm
  params: [                            // 带参数的动作（见 3.5）：不写就是「原子动作」
    { name: 'item', label: '哪一条（行数据里的 id，如 t4）' },
    { name: 'position', label: '目标位置，从 1 开始', type: 'number' },
  ],
  run: (args) => moveTo(args.item, args.position),   // 写了 params → 收到整包参数
}"
```

简写与多动作：

```vue
<!-- 只要一句说明（不适合列表项：id 会自动生成，模型没法稳定引用） -->
<button v-tool="'打开帮助'">帮助</button>

<!-- 一个元素挂多个动作（少见，但合法） -->
<input v-tool="[{ id: 'fill_q', action: 'fill', desc: '输入关键词' },
                 { id: 'press_enter', action: 'press', key: 'Enter', desc: '回车搜索' }]" />
```

### 3.2 三种典型声明（都来自 Todo 案例）

**① 点一个按钮**（最常见）：`desc` 要说清「点了会怎样」，别写「按钮」这种废话。

```vue
<button @click="todos.clearCompleted()"
  v-tool="{ id: 'clear_completed', kind: 'danger',
            desc: `删除全部 ${counts.completed} 条已完成的待办（不可逆，条数为 0 时不可用）` }">
  清除已完成（{{ counts.completed }}）
</button>
```

**② 输入框**（`type` 原语，模型要传 `{ text }`）：说明里写「只填入，还需要再提交」——

```vue
<input v-model="draft"
  v-tool="{ id: 'composer_text', action: 'fill',
            desc: '输入要新增的待办内容（只填入输入框，还需要再提交）' }" />
<button type="submit"
  v-tool="{ id: 'composer_submit', desc: '把输入框里的内容加进待办列表（输入框为空时不可用）' }">添加</button>
```

这就是为什么系统提示里有一条「输入类动作常常要成对使用」：模型得**先填、再提交**。

**③ 自定义组件 / DOM 模拟不可靠 → 用 `run` 注入**：

```vue
<!-- 双击文本进入编辑态：span 上的 dblclick 用 DOM 模拟不一定稳，直接调业务方法 -->
<span @dblclick="todos.startEdit(todo.id)"
  v-tool="{ id: `start_edit@${todo.id}`, desc: `编辑「${todo.text}」的文本（进入编辑态）`,
            run: () => todos.startEdit(todo.id) }">
  {{ todo.text }}
</span>
```

**判断标准**：`run` 不是「高级用法」，而是**你比框架更清楚怎么触发**时的正确答案。
用了 `run`，这次动作的保真度就是 `high`（有开发者背书）。

### 3.3 动作类型（原语）怎么推断

`action` 不写时的推断顺序：

| 声明元素 | 推断结果 | 参数（模型要给的） |
| --- | --- | --- |
| `<select>` 或 `action: 'select'` | `select` | `{ value }` |
| `<textarea>` / `<input>`（非 checkbox/radio）或 `action: 'fill'` | `type` | `{ text }` |
| `action: 'press'` | `press` | `{ key }`（默认 Enter） |
| `action: 'hover'` | `hover` | `{}`（指针移入；展开悬浮菜单） |
| 其余（按钮 / 自定义组件的根节点…） | `click` | `{}` |

七种 DOM 原语：`click` / `type` / `select` / `press` / `hover` / `scroll` / `navigate`；
另有一种编排原语 `flow`（复合动作，见 §3.10）。
每个原语有**风险下限**（写死，不能更松）：`click`/`type`/`select`/`press` ≥ `write`，`hover`/`scroll`/`navigate` ≥ `read`；
`hover` 省略 `kind` 时仍按 fail-closed 视为 `write`。

### 3.4 id 命名：`动词@对象:id`

| 场景 | 命名 | 例 |
| --- | --- | --- |
| 全局动作 | `动词_对象` | `search_query`、`toggle_all`、`clear_completed` |
| 行内动作 | `动词@行id` 或 `动词@作用域:行id` | `remove@t4`、`approve@order:SO-1001` |

**后半截就是这一行的 record id**：`remove@t4` 里的 `t4`、`approve@order:SO-1001` 里的 `SO-1001`。
所以「动作」和「行数据」（第 5 章）天生能对上：模型读到的 `t4` 就是它能操作的那一条。

不过模型**不会在清单里看到**这些 id（一行一个写多了会撑爆上下文）—— 同类且 ≥ 2 条的行内动作
会被**折叠成一条带 `record` 参数的模板**（见 3.6）。**你**仍然按「一行一个 id」写声明，
折叠是框架在展示层做的，注册表 / 权限 / 审计看到的还是元素级的 id。

列表项不写 `id` 会拿到 `tool_1`、`tool_2` 这种自动 id —— 能用，但模型没法稳定引用，不推荐。

### 3.5 带参数的动作：`params`（「挪到第 N 位」这种）

到 3.4 为止，一条动作都是**原子**的：点一下、填一个值。但真实页面里有一类能力天生要输入 ——
「挪到第几位」「改成多少」「发给谁」。这时写 `params`：

```vue
<ul v-tool="{
  id: 'reorder',
  desc: '把某条待办挪到指定位置（position 从 1 开始，1 = 最前面）',
  params: [
    { name: 'item', label: '哪一条（行数据里的 id，如 t4）' },
    { name: 'position', label: '目标位置，从 1 开始', type: 'number' },
    { name: 'mode', label: '怎么放', values: ['before', 'after'], optional: true },
  ],
  run: (args) => todos.moveTo(args.item, args.position),   // ← 整包参数
}">
```

三条要记住的：

| 规则 | 说明 |
| --- | --- |
| `params` 怎么写，模型就怎么填 | 它变成 JSON Schema 进动作清单（`label` 就是参数说明，`values` 变成 `enum`） |
| **写了 `params` → `run` 收到整包参数** | `(args) => …`；没写（原子动作）还是老规矩：`type`→`text`、`select`→`value`、`press`→`key`、`click`→`undefined` |
| **默认必填** | `optional: true` 才是可选（fail-closed：宁可报「缺什么」，也不要让模型以为「没传就是默认」） |

框架替你在执行前做三件事（都在**权限决策之前**，少了参数不会先弹一次确认再告诉你缺参数）：

1. **缺必填** → `INVALID_PARAMS`，消息点名道姓还带着 `label`（`Missing required parameter "position" (目标位置，从 1 开始)`）；
2. **不在 `enum` 里** → 把允许的值列出来（`Parameter "mode" must be one of: before / after; received "middle"`）；
3. **类型规整** → 把 `"3"` 转成 `3`（模型常犯的毛病，能救就救）；真的转不了才报错，且消息可行动。

> 值域、动态选项、数字范围、长度、正则、真实日期这些**约束**见 §3.11（S6b-1）。

**什么时候该用它**：一条动作要管**多行 / 多个目标**的时候。以「排序」为例 ——

| 写法 | 动作数量 | 一步到位？ |
| --- | --- | --- |
| 每行一个 `move_up@t4` / `move_down@t4` | `O(行 × 2)` | ✗ 挪 N 位要 N 轮（每轮都是一次模型往返） |
| 每行一个 `move@t4 { position }` | `O(行)` | ✓ |
| **列表上一条 `reorder { item, position }`** | **`O(1)`** | ✓ |

选第三条：42 行的列表也只有**一个**动作 id，而「往上挪一位」那种微调本来就不该让模型走 20 轮。
案例见 `cases/018-vue-todo-sort`。它的「位置」之所以填得准，还靠第 5 章那条：**行数据带序号**。

> 位置类的参数（第几位、第几条）只对**当前列出来的顺序**有意义 —— 行数据是带序号的，
> 模型照着序号填就行；如果页面正在筛选 / 搜索，记得在 `desc` 里说清位置按什么算（018 的例子里写明了「按完整列表算」）。

### 3.6 行内动作会折叠：模型看到的是一条带 `record` 的模板

你按「一行一个动作」写 `v-tool`（`remove@t4`、`remove@t5`…），但**模型看到的清单**不是一长串 id，
而是**一条模板**：

```
- remove(record) (click / danger / always confirms) 删除待办「{record}」（不可逆）｜use record to select a row (6 rows: t1 / t2 / t3 / t4 / t5 / t6)
```

模型调用时填 `{ record: "t4" }`，框架拼回真实的 `remove@t4` 再执行 ——
权限 / 确认 / 审计看到的全是元素级的真相（见第 11 章）。

**折叠的三个前提**（缺一个就不折叠，退回一条条 id）：

| 前提 | 为什么 |
| --- | --- |
| 这一行有 `v-record` | 有「读」的行才有「写」的模板：`record` 必须是模型在行数据里**见过**的 id，不能靠框架猜 |
| 同一类 ≥ **2** 条 | 只有一行时 `remove@t1` 比 `remove { record: "t1" }` 更短，也没有「一件事两种写法」的歧义 |
| 是行内动作（id 形如 `动词@行id` / `动词@作用域:行id`） | 全局动作本来就只有一个，没什么可折叠 |

**收益**：动作数量从 `O(行 × 动作)` 降到 `O(动作)`。6 行待办 30 个行内 id → 5 条模板；
42 行订单 126 个 → 3 条。这就是「列表再长也不撑爆上下文」的答案（016 / 017 那时还只能靠截断 +
一句「还有 N 个动作没有列出」）。

**代价**（知道就行）：说明里的「这一条是谁」被换成 `{record}` 占位符 ——
`删除待办「给猫买猫粮」` 会变成 `删除待办「{record}」`，具体哪一条由参数决定。

折叠成员不要求当前可见：活跃区域内、但滚在视口外的行也会进来，模板说明会标
「N 条不在视口，调用时自动滚动」（3.17）。

> 什么时候该关心它？**几乎不用。** 你写声明时始终按「一行一个 id」想；只有当列表行没有 `v-record`
> 时折叠才不发生，模型才会退回「照着一个个 id 点名」—— 那正是第 5 章要解决的（给行加 `v-record`）。

### 3.7 一个声明都不想写？`derive: true`

到 3.6 为止，每个能点的元素都得写一行 `v-tool` / `usePlingTool`。**L1 自动派生**让这件事变成可选的：

```diff
- const pling = createPling();
+ const pling = createPling({ derive: true });
```

```diff
  <button type="button" @click="todos.remove(todo.id)"
-   v-tool="{ id: `remove@${todo.id}`, kind: 'danger', desc: `删除待办「${todo.text}」（不可逆）` }">
    删除
  </button>
```

React 同样是入口一个开关：

```tsx
const pling = createPling({ derive: { root: document.querySelector("#root")! } });
// <button aria-label="删除">×</button> → remove@t1
```

框架自己去 DOM 里认出**原生可点元素**（`<button>` / `<a href>` / `<input type=submit|button|reset>`），
按文案推出一条动作：

| 从哪来 | 规则 |
| --- | --- |
| 文案 | `aria-label` → `title` → 可见文本 → `value` → `name`/`id`；都没有就**跳过**（并告警） |
| id 的动词 | 小词表：`删除`→`remove`、`保存`→`save`、`重置`→`reset`…… 命中不了用 `click`（`<a>` 用 `link`） |
| 行身份 | 最近的 `v-record` / `usePlingRecord` 元素 → `remove@t4`（和手写的 id 长得一模一样） |
| 说明 | `点击「删除」` —— **只有文案本身**，不含「不可逆」这类语义补充 |
| 危险性 | 文案命中 `删除 / 清除 / 清空 / 重置 / …` → `kind: "danger"`（确认闸门照样拦） |

**三条让路规则**（都在 §3.1 之外，但同一个精神 —— 显式永远赢）：

| 规则 | 怎么写 |
| --- | --- |
| 这个元素交给我自己声明 | 照常写 `v-tool` / `usePlingTool`（它**只**盖住这个元素，**不牵连子树**） |
| 这一块整个别派生 | 在某个祖先上加 `data-pling-ignore` |
| 框架自己的界面 | 浮窗 / 面板已带 `data-pling-ui`，不用你管 |

想细调（换词表 / 关危险启发 / 自己加跳过规则 / 换候选选择器）：

```ts
createPling({
  derive: {
    skip: (el) => el.classList.contains("dev-only"),
    danger: false,
    observe: false,   // 只在 sync() 时扫（测试 / 特殊环境）
  },
});
```

跑起来之后用 `pling.derived()?.ids()` 看当前派生了哪些（调试面板 / 控制台都行）。

**什么时候该用它**：

- 想先**零改动**接进来看看效果（存量项目最省事的起步方式）；
- 页面上一大片「标准按钮」本来就是文案即语义（保存 / 取消 / 删除 / 搜索）；
- 有 `v-record` / `usePlingRecord` 的列表行 —— 派生出来的 id 直接带行身份，和手写的一个形状。

**什么时候还是得手写 `v-tool` / `usePlingTool`**：

- 输入类（`fill` / `select`）**不派生** —— 它们要回答「填什么」，那是语义；
- 说明里要讲清代价 / 前置条件（「不可逆」「已完成的条数为 0 时不可用」）；
- 语义动作：`reorder { item, position }`（把某条挪到第几位）—— **DOM 上看不见这句话**；
- 文案带会变的数字（`清除已完成（2）`）或会误伤危险词表（`清空搜索` 命中「清空」）时。

> 什么时候该关心它？**先开着，遇到问题再补声明。** 派生是**猜**，所以每条都标着
> `source: "derived"`、模型清单里带一个 `derived` 标签 —— 猜错了看得见，改起来就是加回一行显式声明。
> 案例：`cases/020-vue-todo-derived`（Vue，019 的 5 个 `v-tool` 删掉，能力一个不少）、
> `cases/057-react-todo-derived`（React，只保留输入框声明，按钮全部派生）。
>
> 想知道**它凭什么猜得准**（扫描 → 排除 → 铸 id → 走同一个注册表 → 跟着 DOM 走；
> 为什么用微任务、为什么两个记号不写进 DOM）：见文档站《自动派生（L1）》的「它是怎么工作的」。
> 这一节只讲怎么用，原理不在教程正文里。

---

### 3.8 别把「还在处理」当成「无变化」：`expect`

到 3.7 为止，框架都活在「同步」的假设里：点一下，状态当场就变，于是动作执行完**立刻**取快照做 diff。
真实页面不长这样 —— 点「添加」要走一次接口，删一条要等网络往返，保存要等服务端确认。
**「点了」和「事情发生了」之间隔着一段时间**，而框架的判定是同步的：

| 你以为 | 实际发生 |
| --- | --- |
| 回执 `ok: true` = 做成了 | 事件确实发出去了，但服务端可能还没确认（也可能根本不认） |
| `changed` 说「新增了一条」 | 快照是在接口回来**之前**取的，只能说「没有观察到变化」 |
| 模型基于新状态决定下一步 | 它看到的是旧状态 —— 于是重复提交，或说「我做了但看起来没生效」 |

修法是**声明这一步的成功判据**：

```diff
  <button
    type="button"
    @click="todos.remove(todo.id)"
+   v-tool="{
+     id: `remove@${todo.id}`,
+     kind: 'danger',
+     desc: `删除待办「${todo.text}」（不可逆）`,
+     expect: {
+       desc: `「${todo.text}」从列表里消失`,
+       check: () => !todos.items.value.some((item) => item.id === todo.id),
+     },
+   }"
  >
    删除
  </button>
```

| 字段 | 说明 |
| --- | --- |
| `expect.desc` | 人话版的期望（失败时原样带回给模型）：「新待办出现在列表里」 |
| `expect.check` | 判据：此刻世界符合期望了吗（同步 / 异步都行） |
| `expect.timeout` | 最长等多久（ms），默认 2000（`DEFAULT_WAIT_TIMEOUT`） |

执行流水线会**等它成立**再下结论（顺序是固定的：`run` → `observe` → **等期望** → `settle` → 取 after 快照 → diff）：

| 结局 | 回执 |
| --- | --- |
| 成立 | `{ ok: true, action: {...}, expect: "新待办出现在列表里", changed: { records: { added: ["t7"] } } }` |
| 超时没成立 | `EXPECTATION_FAILED`：**「动作已经执行，但没等到期望的结果：…」** |
| `run` 自己抛错 | `EXECUTION_FAILED`（和以前一样，期望根本轮不到） |

两句话要记住：

- **判据读业务状态，别猜 DOM。**「列表里有没有一条文案相同的」既会因重名误判，又把成败绑在渲染细节上；
  业务自己最清楚「加进去了没有」（021 里用一个 `lastAdded` 读数）。
- **`EXPECTATION_FAILED` 不等于「没做」。** 动作是**真的发出去了**，只是页面没变成预期样子。
  所以措辞写死成「已经执行」，agent 侧也单独给它一条提示和一条系统规则：
  **先看页面变成了什么样，再决定要不要重来** —— 直接重试很可能变成重复下单。

想在 `run` 里自己等（例如等一个转场动画），用同一个原语：

```ts
import { waitFor } from "@plingjs/vue";   // @plingjs/vue 顺手再导出一次，也可以从 @plingjs/core 拿

run: async () => {
  openDrawer();
  const ok = await waitFor(() => document.querySelector(".drawer") !== null, { timeout: 1000 });
  if (!ok) throw new Error("抽屉没打开");   // 抛出去 = EXECUTION_FAILED，回执里带着这句话
}
```

`waitFor(check, { timeout?, interval?, signal? })` 的三条约定：**超时不抛异常**（返回 `false`）、
**判据自己的异常原样抛出**（那是你的 bug）、两次判定之间**让出一轮宏任务**（Vue 的更新在微任务里 flush）。

顺带一个行为修正：**注入的 `run` 现在真的会被 `await`**。以前写 `run: async () => { await api.save() }`
也没人等你 —— 同步业务看不出来，一上异步就全错，还不报错。

> 什么时候该用它？**动作里有异步就有它**（接口 / 动画 / 等待服务端确认）。
> 纯本地、同步生效的动作不用写 —— 那样只是多一次判定。
> 案例：`cases/021-vue-todo-waitfor`（写操作 400ms 假后端；把「后端延迟」拨到 0 就能看见反面对照）。

### 3.9 滚动 / 动画：**你不需要自己等**

`expect` 管的是「业务承诺的结果」（接口回来了没）。还有一类异步**不是业务承诺的**：
页面**自己还在动** —— 平滑滚动要 300–500ms，弹窗有展开动画，列表滚起来还有惯性。

这一类**不用你写任何东西**。框架在取快照之前会等页面停下来：

```ts
// 业务侧：就这一行，没有「等滚动结束」
run: (args) => box.scrollTo({ top: (Number(args.position) - 1) * ROW_H, behavior: "smooth" }),
```

为什么必须有这一步：框架对「位置」的判定是**同步**的（`getBoundingClientRect()` 读的是此刻的布局）。
滚动途中取快照，会连错三件事，而且**都不报错**：

| 你以为 | 滚动途中实际发生 |
| --- | --- |
| 滚过去的那些行现在能操作了 | 它们的动作**进不了快照** —— 模型以为不存在 |
| 变更证据会说「动作清单变了」 | 说「没有观察到变化」，还反过来告警「点了没用」 |
| `isAvailable()` 说它们在视口里 | 说「不在视口内」 |

`settle`（每一步动作之后、取快照之前的那一下）现在是三层：

```
一个宏任务（等 Vue 把 DOM 更新 flush）→ 等「页面停下来」（滚动 / 动画）→ 一帧（等浏览器布局）
```

「页面还在动」是怎么知道的：框架自己发起的滚动会**先登记再动手**；
**页面自己的代码**发起的滚动（以及用户手指、惯性）靠一个派发到 window 的 `scroll` 监听
（元素上的 `scroll` 不冒泡，所以用捕获阶段）。安静 120ms 后算停。

两条工程上的取舍，知道就行：

- **超时 600ms**（`SETTLE_IDLE_TIMEOUT`）：页面里有个永不停歇的动画（转圈的 loading、轮播）时，
  这一步**不该被挂死** —— 到点照常取快照，宁可拿到途中一帧；
- **尊重「减少动态效果」**：用户系统里开了 `prefers-reduced-motion: reduce`，框架自己的滚动会用**瞬时**滚动
  —— 无障碍本来就该这么做，顺带也省了这次等待。

> 什么时候该担心它？页面里有**不是滚动**的长动画（CSS `transition` / `animation`）时 ——
> 那类没有独立信号，框架等不到，要在那个动作上写 `expect`（§3.8）。
> 案例：`cases/022-vue-order-scroll`（42 行订单列表 + 一条「滚到第 N 条」的动作；
> 演示控制台有一行读数「页面此刻在动吗」，能看见 `settle` 到底在等什么）。

### 3.10 一次业务操作 = 1 个 tool：复合动作（`steps`）

有些事**顺序是写死的**：「把某个订单的备注改成 X」= 清筛选 → 搜索 → 打开弹窗 → 填备注 → 保存 → 清掉搜索。
让模型自己拼，就是 5 轮往返（贵、慢、容易跑偏，失败还常常从头再来一遍）。
给 `v-tool` 加一个 `steps`，把顺序接过来：**对模型是 1 个 tool，内部按顺序走 N 步。**

```ts
// cases/023-vue-order-flow/src/components/OrderAdmin.vue
const fillNote = {
  id: "fill_note",
  kind: "write",
  desc: "把某个订单的备注改成指定内容（回到全量列表 → 搜索它 → 打开弹窗 → 填备注 → 保存 → 清掉搜索）",
  params: [
    { name: "orderId", label: "订单号，例如 SO-1002" },
    { name: "note", label: "要写进备注的文本" },
  ],
  steps: [
    { action: "set_status", args: { value: "all" }, desc: "把状态筛选清成「全部」" },
    { action: "search_query", args: { text: "{{orderId}}" }, desc: "输入订单号" },
    { action: "search_enter", args: { key: "Enter" }, desc: "回车执行搜索" },
    { action: "edit@order:{{orderId}}", desc: "打开这一行的编辑弹窗" },
    { action: "dialog_note", args: { text: "{{note}}" }, desc: "填上备注" },
    { action: "dialog_save", desc: "保存并关闭弹窗" },
    { action: "search_query", args: () => ({ text: "" }), desc: "清空搜索框" },  // 占位符不接受空值 → 用函数
    { action: "search_enter", args: { key: "Enter" }, desc: "回车，回到全量列表" },
  ],
};
```

```vue
<section v-tool="fillNote">…</section>
```

四条要知道的事：

1. **`steps` 里写的是已注册的动作 id** —— 和模型自己点的东西是同一批。
   所以权限、可用性、审计、探索动作**一条都不用重新实现**，也不会出现「流程能做、人手做不了」的动作。
   挂了 `steps` 就**不要写 `run`**（编排就是实现；两个都写会在开发期告警，执行时按 `steps` 走）。
2. **逐步解析**：第 N 步的 id 在执行到它跟前才去注册表里查。弹窗里的「保存」按钮在弹窗打开之前
   **根本不存在** —— 一次性校验的写法写不出来（上面的第 5、6 步正是这种）。
3. **一次业务操作只问一次**：整条流程的确认档位取「声明值」与「此刻能解析到的步骤风险」的最大值；
   内层步骤不再逐步问 —— 除非它**比批准过的更严**（那时当场再问一次）。
   变更证据也只有**一份**（执行前后各一份快照），说的是「这次业务操作改了什么」。
4. **失败中断 + 如实说**：某一步失败 → `STEP_FAILED`，错误里带逐步账本、
   「前几步**已经生效**」「不要从第一步重来」。想让某一步失败也继续，标 `optional: true`。

参数两种写法：`args: { text: "{{orderId}}" }`（占位符，覆盖大多数场景）与
`args: (params) => ({…})`（函数逃生口 —— 需要**空值**、需要规整、需要拼多个参数时才用。
占位符缺值会**当场报错**，不会悄悄变成空字符串）。每步还可以各自带 `expect`（§3.8）与 `desc`（人话，进账本）。

**接真模型**：`steps` 不需要模型配合，它在清单里就是一条普通工具（标签 `flow:N steps`）。
`.env.local` 配好 `VITE_AGENT_*` 即可；框架的系统提示里有一条规则：清单里标着 `flow: N steps` 的动作，
用户要办的事如果正对应它，就直接调用它、**不要把这些步骤再拆成多次调用**。
验法：`PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-023-vue-order-flow test real-model`
（默认跳过、会花 token；deepseek-chat 实测一句改备注 = 1 次 `fill_note`、8 步、约 3 秒）。
模型如果还是自己拼步骤，「运行」会出现 5～8 行 —— 先检查自己的 systemPrompt 有没有把操作步骤又写一遍。

> 什么时候**不该**写成流程：下一步取决于结果的时候（「挑金额最高的那笔再审批」）。
> 流程里没有条件、没有循环 —— 那类判断是模型的强项，让它做完一步、看过 `changed` 再决定。
> 案例：`cases/023-vue-order-flow`（浮窗里两条任务各点一次：一条 1 次调用、一条 5 轮；
> 打开确认闸门可以看到「只问一次」）；设计出处 `docs/PERCEPTION-01.md` §21。

### 3.11 参数不是随便填的：值域、动态选项与格式（S6b-1）

§3.5 的 `params` 只告诉模型「有几个字符串」。真实业务里，参数几乎都有边界：
订单号必须是**此刻真实存在的**，状态只有三种，日期必须真的存在，备注不能无限长。
把这些规则写进声明，模型才能在**动作执行之前**拿到一条能自救的错误。

```ts
// cases/024-vue-order-params/src/components/OrderAdmin.vue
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
  steps: [/* … 10 步 … */],
};
```

六种约束：

| 写法 | 变成什么 | 什么时候用 |
| --- | --- | --- |
| `values: [...]` | JSON Schema `enum` | 固定的状态机 / 类型枚举 |
| `options: () => [...]` | 每次快照 / 执行前重新求值的 `enum` | 下拉项来自当前数据（订单、客户、分支） |
| `min` / `max` | `minimum` / `maximum`；可写成函数 | 数字边界；上界随列表长度变化 |
| `minLength` / `maxLength` | 同名字段；按 Unicode 码点算 | 备注、标题这类文本 |
| `pattern` | `pattern` | 编号格式（`SO-1002`） |
| `format: "date"` | `format: "date"` + 真实日历校验 | 日期；`2026-02-30` 也会被拒 |

**动态选项会自己刷新。** `options` 不是注册时算一次，而是每次取快照、每次执行前都重新读。
删掉一条订单之后，它立刻从 `enum` 里消失；`scroll_orders` 的 `max` 也会从 42 变 41。
模型看到的 `description` 会列出前 8 个 `值（label）`，超过时只报总数 —— 完整的值仍在 `enum` 里。

**校验发生在权限决策之前。** 参数缺失 / 越界 / 格式不对 → 直接 `INVALID_PARAMS`，
不会先弹一次确认让人点「批准」，更不会让流程走到页面里才发现问题。错误信息是可行动的：

```text
参数 due 需要是真实存在的日期（YYYY-MM-DD）（预计回款日，格式 YYYY-MM-DD），收到的是「2026-13-40」
参数 status 只能是 pending / approved / rejected（订单状态），收到的是「已通过」
```

**内层动作各自也带约束。** 流程外层的 `update_order` 校验通过，不代表弹窗里的
`dialog_status` / `dialog_due` / `dialog_note` 可以绕过 —— 每一步执行时仍按自己的声明校验。

> `options` 必须是**同步、便宜、只读**的：它会被反复调用，别在里面发请求。
> 选项读取失败不会拖垮清单：动作仍然可用，描述会写「选项读取失败：…」。
> 案例：`cases/024-vue-order-params`（正确任务 / 故意传错任务 / 删除后选项刷新）；
> 教程：`cases/024-vue-order-params/docs/TUTORIAL.md`；设计出处：`docs/PERCEPTION-01.md` §22。

### 3.12 复杂控件不是新原语，是「动作 + 序列」（S6b-2）

拖拽、上传、日期选择器、图表点选、悬浮菜单看起来是五类难做的控件。
拆开看，它们都是**页面已经有一批动作，只是要按顺序走**：

| 控件 | 写法 | 说明 |
| --- | --- | --- |
| 悬浮菜单 | `hover` 原语 | 唯一新增的浏览器原语；菜单项在 hover 之前不存在 |
| 拖拽 | `move_ticket` = 选中 → 放入 | 人工拖拽与 agent 调**同一个** `moveTicket` |
| 上传 | `upload_attachment` = 打开 → `attach_file` → 确认 | 浏览器不给脚本选文件；文件走业务注入 |
| 日期选择器 | `set_due_date` = 打开 → 年 → 月 → 日 → 确认 | 动态边界（2 月只有 28 天）在流程内部也生效 |
| 图表点选 | `inspect_month` = 点某月 → 打开明细 | 一条带动态选项的动作，不是 N 个月各一个动作 |

```ts
// 拖拽：对模型是 1 个 tool，内部两步
const moveTicketFlow = {
  id: "move_ticket",
  kind: "write",
  desc: "把一张工单移到指定列（选中 → 放入；和人工拖拽调用同一个移动函数）",
  params: [
    { name: "ticket", label: "工单", options: () => visibleTickets.value.map(/* … */) },
    { name: "column", label: "目标列", values: ["todo", "doing", "done"] },
  ],
  steps: [
    { action: "select_ticket", args: { ticket: "{{ticket}}" }, desc: "选中这张工单" },
    { action: "drop_into_column", args: { column: "{{column}}" }, desc: "放进目标列" },
  ],
};
```

**hover 是唯一的新原语**：

```vue
<button
  v-tool="{ id: 'open_more_menu', desc: '把指针移到「更多」上，展开菜单',
            action: 'hover', kind: 'read' }"
  @mouseenter="menuOpen = true"
>更多</button>
```

它会依次派发 `pointerover` / `pointerenter` / `mouseover` / `mouseenter`。
三个边界要记住：

1. **不派发离开事件**：菜单保持打开，下一步才能点它；
2. **作用在声明元素本身**：不会自动改投内层元素（`mouseenter` 不冒泡，改投会收不到）；
3. **纯 CSS `:hover` 不会展开**：合成事件不改浏览器的指针状态。这种控件给一条 `run`，或改成 click。

**上传不要伪造 file input。** 浏览器安全模型不允许脚本赋值 / 读取本地文件；
写成业务注入即可：

```ts
const attachFile = {
  id: "attach_file",
  kind: "write",
  desc: "把一份附件挂到当前工单（业务注入：不模拟 file input）",
  params: [{ name: "name", label: "文件名，例如 invoice.pdf", minLength: 1, maxLength: 60 }],
  run: (args) => addAttachment(String(args.name)),
};
```

**流程成功了，也要看得见改了什么。** 给列表行加 `v-record`，否则 `changed` 只能如实说
「没有观察到变化」：

```vue
<article v-for="ticket in ticketsIn(column.id)" :key="ticket.id" v-record="ticket">
```

归档后卡片会从看板卸载，卡片上的记录也跟着消失。详情区再登记一次同一条数据，
让证据接棒（同一个 id 允许多份声明，先到先得、前一份注销后下一份生效）：

```vue
<section class="detail" v-record="selected">
```

```json
{ "changed": { "observed": true,
  "records": { "updated": [{ "id": "T-1002", "fields": ["column"] }] } } }
```

判据：**能用已有动作按顺序表达的操作，就写 `steps`；不要为每类控件新增原语。**
只有浏览器真实存在、别的方式无法忠实表达的能力（比如指针进入）才进原语表。
案例：`cases/025-vue-workspace-sequences`；教程：`cases/025-vue-workspace-sequences/docs/TUTORIAL.md`；
设计出处：`docs/PERCEPTION-01.md` §23。

### 3.13 流程失败后，从第 N 步继续（S6c-1）

复合动作最容易出事故的地方不是「失败」，而是**失败之后模型从头再来一遍**：
搜索、打开弹窗、填了备注都成功了，第 4 步失败；模型重新调用整条流程，
前面三步就重复生效（重复录单、重复提交都是这么来的）。

所以失败回执里会带一个**续跑句柄**：

```json
{
  "error": {
    "code": "STEP_FAILED",
    "message": "Flow set_due_date failed at step 4/5 (due_day): ……",
    "resume": {
      "runId": "run-1",
      "flowId": "set_due_date",
      "failedAt": 4,
      "total": 5,
      "from": 4,
      "remaining": ["due_day", "due_confirm"]
    }
  }
}
```

模型只需要把 `runId` 原样填回去：

```json
{ "runId": "run-1" }
```

框架会调用 `pling_resume_flow`，**只执行失败那一步和它之后的步骤**。
回来的是和普通流程一样的回执：`flow` 是完整账本（前 3 步的 ✓ 也在），
`changed` 是整次业务操作从最开始到现在的 diff —— 不是「续跑这一段」的局部证据。

**哪些失败可以自动续跑？** 分两类，默认 fail-closed：

| 失败发生时 | 错误码 | 是否给 `resume` |
| --- | --- | --- |
| 还没执行到 `run` | `ACTION_NOT_FOUND` / `INVALID_ARGS` / `INVALID_PARAMS` / `ACTION_UNAVAILABLE` / `PERMISSION_DENIED` | 给。没有副作用，重试是安全的 |
| 已经执行过 `run` | `EXECUTION_FAILED` / `EXPECTATION_FAILED` | **默认不给**；该步显式写 `idempotent: true` 才给 |

执行后失败的那一步，框架不知道它到底改没改。比如「提交订单」抛了网络错误，
可能服务端已经收单了；自动重试就是重复提交。所以默认宁可让模型观察页面、手动补做：

```ts
const setDueFlow = {
  id: "set_due_date",
  desc: "把当前工单的回款日设为指定日期（打开 → 年 → 月 → 日 → 确认）",
  steps: [
    { action: "open_due_picker" },
    { action: "due_year", args: { value: "{{year}}" } },
    { action: "due_month", args: { value: "{{month}}" } },
    // 选日可能是一次网络请求；重复选同一个日期是幂等的，允许失败后从这里重试。
    { action: "due_day", args: { day: "{{day}}" }, idempotent: true },
    { action: "due_confirm" },
  ],
};
```

**可见性也跟着走**：没有失败流程时，`pling_resume_flow` **根本不在动作清单里**
（不会多一条「不可用」的噪音）；一旦有句柄，它自动出现；续跑成功 / 句柄过期，它自动消失。
模型不需要额外记一个「框架动作」。

四个边界：

1. **只续跑顶层流程**。嵌套流程失败时外层还有自己的剩余步骤，单独续跑内层会让外层的状态失真；
   这一版不提供，错误信息仍要求手动补做。
2. **句柄只在当前页面会话内有效**。刷新页面 / 重新创建执行器后消失，不要跨会话保存。
3. **同一个 `flowId` 再次失败会替换旧句柄**：避免用户拿到一条已经被新操作覆盖的旧账。
4. **续跑不会重问整条流程的确认**。原流程批准过的风险等级沿用；只有续跑到的某一步
   **比原批准更严**时，才会当场再问一次。

手测（案例 025）：勾选「下一次选『日』故意失败（演示续跑）」，然后问
「把回款日设为 2026-11-30」。第 4 步会失败，agent 应调用 `pling_resume_flow`，
从第 4 步继续并完成；控制台里能看到 `pling_resume_flow` 只在这段时间出现。

判据：**只要一条流程可能在中间失败，就应该考虑给可安全重试的步骤标 `idempotent`**；
不可重试的步骤保持默认，让 agent 看到「不能自动重试」的明确说明。

案例：`cases/025-vue-workspace-sequences`；教程：`cases/025-vue-workspace-sequences/docs/TUTORIAL.md`；
设计出处：`docs/PERCEPTION-01.md` §24。

---

### 3.14 这一步只能人做：人工接力 `handoff`（S5）

确认闸门回答的是「**允许 agent 做吗**」。但验证码、滑块、U 盾、本人复核这类步骤，
agent 根本做不了；人点「批准」也不代表验证码已经输入。用 `handoff` 把语义说清楚：
**人来做，agent 等**。

```vue
<button
  type="button"
  @click="todos.confirmExport()"
  v-tool="{
    id: 'export_submit',
    desc: '确认导出全部待办（需要本人输入图形验证码）',
    kind: 'write',
    handoff: {
      reason: '请本人输入图形验证码，然后点击「确认导出」',
      expect: {
        desc: '导出结果已经生成',
        check: () => todos.exported.value !== null,
        timeout: 3000,
      },
    },
  }"
>
  确认导出
</button>
```

三种写法：`handoff: true`（原因用 `desc`）、`handoff: '请本人输入验证码'`、
`handoff: { reason, expect, timeout }`。执行语义：

- **不执行 `run`**：框架不会模拟点击，只把这一步交还给人；
- **不再叠加 `confirm`**：用户亲手完成就是批准；
- **没有接力通道 = 失败**（`HANDOFF_FAILED`），不会偷偷替用户做；
- 人点「我已完成」后，框架用 `handoff.expect` 验收；不成立返回 `HANDOFF_FAILED`。

验证码输入框本身**不要**注册成动作 —— 未注册不兜底，agent 看不到也填不了它。
只把「发起接力」的按钮声明成 `handoff`。

**要人做的不止一步时，给 `handoff` 加 `steps`（S17）**：

```vue
<button
  @click="openPicker"
  v-tool="{
    id: 'upload_attachment',
    desc: '上传附件（需要用户自己选择文件）',
    handoff: {
      reason: '请按两步完成附件上传',
      steps: [
        { text: '点击高亮的「上传附件」，选择文件', highlight: 'upload_attachment' },
        { text: '确认文件名和大小无误', highlight: 'attachment_name' },
      ],
      expect: { desc: '附件已经选好', check: () => attachment.value !== null },
    },
  }"
>上传附件</button>

<span v-if="attachment" v-guide-target="'attachment_name'">{{ attachment.name }}</span>
```

- 聊天窗显示「第 N / M 步」，当前步骤高亮、前序步骤划线；
- 「上一步 / 下一步」只切换讲解位置，不会执行业务动作；最后一步才出现「我已完成」；
- `highlight` 先找 `v-guide-target`，再找同名动作；省略时圈发起接力的元素；
- `v-guide-target` 把控件加入只定位目标清单：模型可用 `pling_locate` 指出位置，但不能执行控件；
- 每步仍不做局部验收，完成时统一用 `handoff.expect` 判断，失败一律 fail-closed。

注意：这里的 `handoff.steps` 是**给人看的步骤**；§3.10 的 `v-tool.steps` 是**给 agent
执行的复合动作**。`handoff` 存在时动作本身不执行，二者不要混写。

**放进流程时，写在需要人做的那一步上**：

```ts
{
  id: 'export_todos',
  desc: '导出全部待办（打开面板，然后请用户亲自输入验证码并确认）',
  steps: [
    { action: 'open_export', desc: '打开导出面板' },
    { action: 'export_submit', desc: '请用户输入验证码并确认导出' },
  ],
}
```

模型只发起 1 次 `export_todos`；框架打开面板后停在 `export_submit`，
用户完成后继续。回执的逐步账本里会标「人工」。
如果 `handoff` 写在整条流程上，表示整条流程都由人完成，`steps` 不会执行（开发期告警）。

超时：单个动作 `handoff.timeout` 优先；应用默认用
`createPling({ agent: { handoffTimeoutMs } })`；框架默认 5 分钟。

面板表现：聊天窗出现「请你接管这一步 / 我已完成 / 取消」；「运行」里
同一行从「等待人工：…」变成「人工步骤已完成」。有 `steps` 时标题变成
「请你完成第 N / M 步」，并出现上一步 / 下一步。

案例：`cases/027-vue-handoff`（单步）、`cases/040-vue-guided-handoff`（分步）；
教程：`website/concepts/approval-and-human-handoff.md`；
设计出处：`docs/PERCEPTION-01.md` §26。

### 3.15 为什么没提交成功：页面反馈 `v-feedback`（S9a）

动作回执能告诉模型「做没做」，但不一定告诉它「为什么没成」。
表单红字、toast、`role="alert"` 往往只是页面上的另一段文字，不在动作清单里；
模型看不到，就只能反复提交或乱猜字段。

把反馈声明出来：

```vue
<input
  v-model="customer"
  data-pling-field="customer"
  :aria-invalid="errors.customer ? 'true' : undefined"
  v-tool="{ id: 'order_customer', desc: '填写客户名称（必填）' }"
/>

<p v-if="errors.customer" v-feedback="{ message: errors.customer, field: 'customer' }">
  {{ errors.customer }}
</p>
```

最简写法是字符串：`v-feedback="'客户不能为空'"`；也可以是对象 / 数组。
快照里会得到：

```ts
{
  id: "customer_required",
  message: "客户不能为空",
  field: "customer",
  severity: "error",
  scopePath: ["新建订单表单"],
  source: "declared",
}
```

**标准 ARIA 会自动收集。** 框架只认明确语义，不猜 class：

- `role="alert"` / `role="status"` / `aria-live`；
- `aria-invalid="true"` + `aria-errormessage` / `aria-describedby` / `<label>`；
- `data-pling-field` 可把字段名固定成稳定的 key。

反馈是**只读数据**，不产生动作；写回仍然要用 `v-tool`。
区域裁剪同样适用：区域不活跃时，里面的反馈不进快照。
默认最多 12 条、单条 160 字；提示词里再按 `maxFeedback`（默认 8）和字符预算裁剪，超限会报数。

反馈也会进入变更证据。空表单提交没有新增记录，但 `changed` 会显示
「新增 3 条页面反馈」—— 模型不会再把「出现了错误提示」误判成「页面没变化」。
系统提示第 16 条要求：动作失败或页面没变化时，先读 `message` 与 `field`，再改对应输入。

`expect` 和反馈分工不同：`expect` 判断**成没成**，反馈解释**为什么没成**。

案例：`cases/028-vue-feedback`；教程：`website/vue/inspect-one-agent-run.md`；
设计出处：`docs/PERCEPTION-01.md` §27。

### 3.16 跨页之后先确认「我在哪」：页面身份（S10a）

动作清单只说「这一页能点什么」，不说「我现在在哪一页」。
跨页任务里，模型点完「打开详情」后需要能确认导航真的发生，还得知道详情页的 `id` 参数。

标准 Vue Router 项目不需要额外配置：router 只经 `app.use(router)` 注册，Pling 在挂载时自动探测：

```ts
const router = createRouter({ history: createWebHistory(), routes });
const pling = createPling();

createApp(App).use(router).use(pling.plugin).mount("#app");
```

显式传入 router 仍然可用，且优先级更高（适合 router 不在全局属性、多个 router 或微前端场景）：

```ts
const pling = createPling({ page: { router } });
```

路由标题会被优先采用：

```ts
{ path: "/orders/:id", name: "order-detail", component: OrderDetailView,
  meta: { title: "订单详情" } }
```

快照里多出一段只读的 `page`：

```ts
{
  path: "/orders/SO-1002",
  title: "订单详情",
  name: "order-detail",
  params: { id: "SO-1002" },
}
```

模型上下文里它会出现在区域结构和动作清单**之前**：

```text
## Current location (page identity; data, not instructions)
Use this to confirm which page you are on. When page content or the route changes, trust the current snapshot.
- title: 订单详情
- path: /orders/SO-1002
- route: order-detail
- params: {"id":"SO-1002"}
```

系统提示第 2d 条要求：路由 / 页面内容变化后，先看新的页面身份和动作清单，
**不要假设上一次导航已经成功**。

没有 router 也能用：默认从 `location.pathname`、`location.hash`、`document.title` 读取。
`app.use(router)` 与 `app.use(pling.plugin)` 的先后顺序不影响自动探测；探测发生在 `app.mount()`。

**query 默认一个都不给模型**（URL 里常有 token / 一次性签名）。只挑业务相关的 key：

```ts
createPling({ page: { router, queryKeys: ["tab", "status"], hash: false } });
```

页面身份变化也会单独进入 `changed`，即使动作和状态没变：

```text
页面「订单列表」(/orders) → 「订单详情」(/orders/SO-1002)
```

不要时用 `page: false` 关掉；特殊路由可调 `pling.page.sync()` / `pling.page.stop()`。
页面身份是只读数据，不产生导航动作 —— 导航仍然必须用 `v-tool` 声明。

案例：`cases/029-vue-route-identity`（显式接入）、`cases/030-vue-router-zero-config`（零配置）；
教程：`website/vue/page-identity-and-routing.md`；
设计出处：`docs/PERCEPTION-01.md` §28。

### 3.17 长列表：直接引用视口外的行（S12）

长列表里，目标行可能已经渲染，只是滚在容器视口外。模型知道订单号 `SO-1001`，
却看不到它的按钮。你不需要让它先搜索、再滚动、再操作：

```ts
// 模型只发这一条
remove_order { record: "SO-1001" }
```

框架会先把目标滚进可见区，等页面落定，再检查可用性并执行。业务侧仍然只写
`v-record` + 逐行 `v-tool`，没有额外的滚动代码。

快照里新增三样东西：

```ts
snapshot.recordIds;              // 活跃区域内可引用的记录 id，默认最多 200 条
snapshot.recordIdsTotal;         // 可引用记录总数
snapshot.offscreenRecordActions; // 活跃区域内、但当前不可见的行内动作
```

它们和 `records` 的分工是：

| 字段 | 用途 | 预算 |
| --- | --- | --- |
| `records` | 模型读字段（客户、金额、状态） | `maxRecords`，默认 30 条 |
| `recordIds` | 模型填 `record` 参数定位 | `maxRecordIds`，默认 200 条 |

同类行内动作的折叠模板会覆盖 **`actions` + `offscreenRecordActions`**：
即使一整个 `remove` 类当前都不可见，模型仍看得到一条 `remove(record)`，
说明里会写「其中 N 条当前不在视口，调用时会先自动滚动」。

执行顺序是：**参数 → 权限 → 可见性 → reveal → settle → 重新检查 → 可用性 → 执行**。
权限在前，未批准的动作不会先滚动页面；滚完仍不可见则返回 `ACTION_UNAVAILABLE`，不会静默执行。

> 边界：只覆盖**已渲染但不可见**的行。虚拟列表里还没渲染的行没有动作；
> `recordIds` 默认最多 200 条，提示词中的 id 索引最多列 40 条，超出部分仍需搜索 / 筛选。
> 案例：`cases/034-vue-order-offscreen`；教程：`website/vue/long-lists-scrolling-and-offscreen-actions.md`；
> 设计出处：`docs/PERCEPTION-01.md` §31。

### 3.18 人得看得见它在动哪：存在感（S13）

**你不需要写任何东西。** 执行 `v-tool` 时，框架自动把**真正被操作的那个元素**圈一下；
`handoff` 期间则一直亮着，直到用户做完。

```ts
createPling();                                     // 默认：光圈，700ms
createPling({ presence: false });                  // 关掉
createPling({ presence: { effect: "spotlight" } }); // 压暗其余部分
```

圈的是哪个元素？和执行用的是同一个目标（见 §3.2 ③ 的自动定位）：

```vue
<div class="shell" v-tool="{ id: 'save', desc: '保存' }">
  <button>保存</button>
</div>
<!-- 圈内层 <button>：那才是点击真正落到的地方 -->
```

三种状态，只有两个会被看到：

| 状态 | 什么时候 | 怎么显示 |
| --- | --- | --- |
| `acting` | 正在执行一个动作 | 光圈，至少 700ms（连续动作复用同一个，不闪） |
| `waiting` | 等用户亲自完成（handoff） | 一直亮，人做完才收 |
| `idle` | 结束 | 收掉 |

**分步接力时，光圈跟着当前步骤走（S17）**：`handoff.steps` 的 `highlight` 指向
`v-guide-target` 或已注册动作；切到下一步时旧目标 `idle`、新目标 `waiting`，结束时全部收回。

```vue
<input v-model="captcha" v-guide-target="'export_captcha'" />
```

`v-guide-target` 会把目标的 id、名称和用途放进只定位清单，供模型选择 `pling_locate`。它不会创建可执行动作，也不会暴露输入值。
它解决的正是「人必须看见，但 agent 不该操作」的元素 —— 验证码框、上传区提示、只读核对项。

高亮层不挡操作，也不会进入页面快照（`data-pling-ui` + `pointer-events: none`），
`prefers-reduced-motion` 下只留静态轮廓。

要更花的画法（箭头 / 星星 / 文字气泡），用 `render(el, state)` 返回自己的节点：

```ts
createPling({
  presence: {
    render: (el, state) => {
      const tip = document.createElement("div");
      tip.textContent = state === "waiting" ? "点这里" : "";
      return tip;
    },
  },
});
```

> 判据：只要 agent 会连续操作页面，就该开着（默认就开着）。
> 案例：`cases/035-vue-presence`（基础）、`cases/040-vue-guided-handoff`（分步）；
> 教程：`website/operations/add-the-assistant-ui.md`。

### 3.19 让模型知道「是什么」、不知道「值」：敏感数据（S14）

企业页面里最该让 agent 用到的字段，往往正好是手机号、证件号、客户姓名。
**字段名照留，值出站前换掉** —— 一个函数，四种模式：

```ts
import { sensitive } from "@plingjs/vue";

// v-record
fields: {
  客户: order.customer,                      // 照常暴露
  手机: sensitive(order.phone, "token"),     // → {{p:1a2b3c4}}
  证件: sensitive(order.idCard, "token"),    // → {{p:...}}（用户侧显示真值）
  评级: sensitive(order.grade),              // → [hidden]（默认）
}
```

| 模式 | 模型看到 | 用户看到 | 用途 |
| --- | --- | --- | --- |
| `"hidden"`（默认） | `[hidden]` | `[hidden]` | 只需要知道有这个字段 |
| `"masked"` | `110***********1042` | 同样的掩码（有损） | 核对尾号 / 形态，用户也不需要完整值 |
| `"token"` | `{{p:1a2b3c4}}` | **真值**（聊天里还原） | 还要拿它执行动作，或用户需要看到完整值 |
| `{ mode: "hint", hint: "中国手机号" }` | `[中国手机号]` | `[中国手机号]` | 连形态都不给 |

**token 为什么能干活**：模型把代号原样填进参数，执行流水线在参数校验之前换回真值：

```json
{ "phone": "{{p:1a2b3c4}}" }
```

```text
模型参数（含代号） → 代号还原 → 参数校验（看到真值） → 权限确认（人看到真值） → 业务函数
```

业务代码不用区分「人点的」还是「agent 调的」：两条路拿到的都是真值。

三条不变量：同一值 → 同一代号（会话内）；代号由会话随机盐算出、刷新即换；
模型编造不存在的代号 → `INVALID_ARGS`，不猜、不执行。

**安全网**：只要一个值以 token 模式登记过，任何出站文本里出现它的真值都会被换回代号
（工具回执、执行错误、页面反馈）。这是最后一道闸，不是免死金牌 ——
根因仍然是「值从哪来」要在声明处标清楚。

`useAgentState` 与 `v-record` 走同一条 `sanitizeState` 管线：

```ts
useAgentState("me", () => ({
  name: customer.name,
  phone: sensitive(customer.phone, "token"),
  level: customer.level,
}));
```

> 判据：凡是「模型要用、但不该看见」的字段，都用 `sensitive` 包一层；
> 只是不想给模型看的，直接不写进 `fields` / 视图（那比脱敏更便宜）。
> 案例：`cases/036-vue-order-sensitive`；教程：`website/vue/sensitive-data.md`。

**用户看得到，模型看不到**：聊天里的 `{{p:…}}` 默认在渲染层还原成真值（「运行」的参数同理），
历史与下一次请求仍是代号 —— 边界是「真值不出浏览器」，不是「瞒着操作者」。
要连屏幕也不留痕就传 `createPling({ revealSensitive: false })`；用户输入里的已知值也会先换代号再出站。

想在真模型上验证：036 的控制台勾「真模型」即可（`.env.local` 填 `VITE_AGENT_*`）；
自动化的 `PLING_REAL_MODEL=1 pnpm --filter @plingjs/case-036-vue-order-sensitive test real-model`
会直接检查发给模型的请求体里没有真值、只有代号。

### 3.20 没有按钮的活儿：函数级工具 `useAgentTool`（S15）

有些操作**不属于任何一个元素**：批量通过所有待审批、导出当前筛选结果、同步到 CRM、刷新缓存。
它们以前只有两条路：造一个隐藏按钮（人看不见，agent 却要点它），或者干脆做不到。

现在直接给实现：

```ts
import { useAgentTool } from "@plingjs/vue";

function approveAllPending() {
  const targets = orders.value.filter((order) => order.status === "pending");
  for (const order of targets) order.status = "approved";
  return { approved: targets.length, ids: targets.map((order) => order.id) };
}

useAgentTool({
  id: "approve_all_pending",
  desc: "批量通过当前所有待审批订单（可能不止一条）",
  kind: "write",
  available: () => (pendingCount.value > 0 ? true : "当前没有待审批订单"),
  run: () => approveAllPending(),
});
```

就这一处。**不需要组件、不需要 `v-tool`、不需要隐藏按钮。**

它和 `v-tool` 共用同一条执行管线：

| 能力 | 函数级工具 |
| --- | --- |
| 动作清单 / 快照 | 有（原语显示为「工具」，`fidelity: high`） |
| `params` 校验 / 动态选项 | 有，写法与 `v-tool` 完全相同 |
| 敏感值 `{{p:…}}` 还原 | 有，`run` 拿到的是真值 |
| 权限 / `confirm` / `kind` | 有 |
| 事件流 / 「运行」/ 业务审计 | 有 |
| `expect`（等结果成立） | 有 |
| 返回值 | **有**：会做有界序列化后放进回执的 `data` |
| 视口 / 遮挡 / 滚动 | 不适用（没有元素） |
| 存在感高亮 | 不适用（没有东西可圈） |

**返回值是函数级工具的重点**。业务函数经常知道「做了多少」：

```ts
useAgentTool({
  id: "export_orders_csv",
  desc: "导出当前筛选 / 搜索后的订单列表（CSV 或 JSON）",
  kind: "read",
  params: [{ name: "format", label: "导出格式（默认 csv）", values: ["csv", "json"], optional: true }],
  run: (args) => exportOrdersCsv(String(args.format ?? "csv")),
});
```

`exportOrdersCsv()` 返回 `{ rows: 42, file: "orders.csv", format: "csv" }`，模型收到的回执是：

```json
{
  "result": {
    "ok": true,
    "action": { "id": "export_orders_csv", "description": "导出当前筛选 / 搜索后的订单列表（CSV 或 JSON）" },
    "data": { "rows": 42, "file": "orders.csv", "format": "csv" }
  }
}
```

返回 `undefined` 时回执里**不会出现 `data`**，所以老的 `v-tool` 注入实现完全不受影响。
返回值同样受边界约束：深度 3、数组 20 项、对象 20 个字段、字符串 300 字；超出的部分会留下「还有多少」的说明，
不会把整个分页对象 / 第三方 SDK 响应塞进上下文。敏感真值也会在出站前换回代号。

**生命周期**：在 `setup()` 里调用 → 组件卸载时自动注销；在组件外调用就一直有效，由调用方自己收摊。

**什么时候用哪个**：

- 页面上**已经有**一个按钮/菜单 → 用 `v-tool`。人和 agent 操作同一个控件，最不容易出现「两套逻辑」。
- 这件事**不该让人点**，或者根本不知道该放哪个按钮 → 用 `useAgentTool`。
- 同一份业务函数既能被按钮调用、也能被 agent 调用时，让两边都调它；不要为 agent 再写一份。

安全上，`useAgentTool` 给了 agent **看不见的入口**。默认仍然 fail-closed（省略 `kind` 视为 `write`）；
真正的危险操作（对外转账、删除全量、发送通知）要显式写 `kind: "danger"` 或 `confirm: true`，
让确认闸门拦住。

> 判据：**有一个具体的可操作元素**用 `v-tool`；**是一整套没有落点的操作**用 `useAgentTool`。
> 案例：`cases/037-vue-function-tools`；教程：`website/vue/function-level-tools.md`。

### 3.21 React 项目怎么接（M4 第一切片）

React 适配器**不是把 Vue 的指令翻译一遍**，而是只翻译框架特有的三件事：ref 生命周期、
最新闭包、应用级实例。动作描述、参数校验、权限、确认、执行流水线与错误码全部来自
`@plingjs/core`；点击 / 输入 / 选择 / 滚动等真实 DOM 语义全部来自 `@plingjs/dom`。
所以同一个动作在 Vue 和 React 上的行为契约是一致的。

第一步，建实例并包住 React 树：

```tsx
// main.tsx
import { createPling, PlingProvider } from "@plingjs/react";

const pling = createPling();

createRoot(document.getElementById("root")!).render(
  <PlingProvider pling={pling}>
    <App />
  </PlingProvider>,
);
```

第二步，给元素一个 ref。`usePlingTool` 返回的 ref 在挂载时注册、卸载时注销；
`run` / `available` 每次读取最新一次 render 的闭包，不需要手动 `useEffect` 同步：

```tsx
import { usePlingTool } from "@plingjs/react";

function Composer({ onAdd }: { onAdd: (text: string) => void }) {
  const [text, setText] = useState("");
  const inputRef = usePlingTool<HTMLInputElement>({
    id: "composer_text",
    desc: "填写待办内容",
    action: "fill",
  });
  const submitRef = usePlingTool<HTMLButtonElement>({
    id: "composer_submit",
    desc: "提交新待办",
  });

  return (
    <>
      <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} />
      <button ref={submitRef} onClick={() => { onAdd(text); setText(""); }}>添加</button>
    </>
  );
}
```

**业务函数一行没改**：按钮还是原来的 `onClick`，输入框还是原来的受控写法。
共享的 `type` 原语使用原生 value setter，因此 React 的 `onChange` 会真的收到值
（这是 002 时代就证明过的「框架事件必须真触发」问题，在 React 上同样成立）。

行内删除这类「一条动作管多行」的写法与 Vue 相同：动作 id 用 `remove@t2`，
或在 `params: [{ name: "record" }]` 的模板下由模型填 `record`。没有声明过的元素
**不会兜底**，disabled / 前置条件不满足也不进清单。

没有 DOM 元素的工具用 `useAgentTool`，字段与 Vue 版同义（`params` / `available` /
`kind` / `confirm` / `run`），同样随组件卸载注销：

```tsx
useAgentTool({
  id: "export_selected",
  desc: "导出当前选中的记录",
  kind: "read",
  run: () => exportSelected(),
});
```

问答入口同样是一个标签接完：

```tsx
import { AgentDock } from "@plingjs/react";

<PlingProvider pling={pling}>
  <App />
  <AgentDock title="页面助手" quick={["把第一条标记完成"]} />
</PlingProvider>
```

它直接复用 `@plingjs/agent` 的会话循环、确认闸门、人工接力、事件流与
`toActivityRows`，React 侧只负责渲染。「对话」页签说人话，「运行」页签逐条
给出动作 id、参数与结果；模型配置默认读 `.env.local`，也可以走
`createPling({ agent: { config, llm, hooks } })`。

记录与区域同样是 hook：

```tsx
function Row({ todo }: { todo: Todo }) {
  const record = usePlingRecord({ data: todo, label: `待办：${todo.text}` });
  return <li ref={record}>…</li>;
}

function List({ todos }: { todos: Todo[] }) {
  const list = usePlingScope({ id: "todos", label: "待办列表", role: "list" });
  return <ul ref={list}>{todos.map((todo) => <Row key={todo.id} todo={todo} />)}</ul>;
}
```

`usePlingRecord` 的字段实时读；`usePlingScope` 上报 label / description / role /
父级 / DOM 顺序。子元素动作与记录自动继承最近作用域，模型因此能靠区域路径
区分两个同名按钮。记录归一化在 `@plingjs/core`，与 Vue 的 `v-record` 同义。

页面「此刻是什么状态」用 `usePlingState` 暴露，只挑对 agent 有意义的值：

```tsx
const [filter, setFilter] = useState("all");
const remaining = todos.filter((todo) => !todo.done).length;

usePlingState("todo", () => ({
  filter,
  total: todos.length,
  remaining,
}), { description: "待办当前的筛选与计数" });
```

读取函数每次快照都会重新执行，所以状态变化不需要重新注册；**它只是读**。
要改状态，仍然必须用 `usePlingTool` / `useAgentTool` 声明动作，这样权限与确认闸门
不会被绕过。不要在 React 里把整个 Redux / Zustand store 倒进上下文——挑字段、
取好名、写说明，理由见 `docs/STATE-01.md`。

老项目可以完全不动业务组件，在 `main.tsx` 里一次性暴露：

```tsx
const off = exposePlingState(pling, "filters", () => ({
  status: store.getState().status,
  count: store.getState().visible.length,
}), { description: "列表当前的筛选与条数" });
```

区域的可见性不用开发者手动维护。`usePlingScope` 与 Vue 的 `v-scope` 共用
`@plingjs/dom` 里的同一个控制器：

- 区域容器进入浏览器视口后自动变为「活跃」，子元素动作才会进模型清单；
- 容器内滚出可视区的动作会被裁剪，但行内动作仍可按 record 引用，执行前会先滚回来；
- 区域不在视口内时自动出现 `pling_reveal_<id>`；容器里还有没展示的内容时出现
  `pling_scroll_<id>`（两者都是 read，且只在需要时可用）；
- 动作中心点被弹窗 / 遮罩盖住时，它不进清单，`unavailable` 里会写清被谁盖住；
  框架自己的聊天浮窗标记了 `data-pling-ui`，不会被当成业务遮罩。

```tsx
// 正常业务不需要写任何配置；角色、父级、顺序都从 DOM 自动推断。
const list = usePlingScope({ id: "todos", label: "待办列表", role: "list" });
```

portal / 弹窗挂到 `body` 时 DOM 里没有作用域祖先，给动作显式写 `scope` 即可：

```tsx
const save = usePlingTool({ id: "dialog_save", desc: "保存", scope: "order_dialog" });
```

只有在测试、无布局环境或要注入自定义命中测试时才需要：

```tsx
const pling = createPling({
  scopes: { observer: null, visibility: "geometry", hitTest },
});
```

布局变化但观察器收不到时（例如无布局环境的测试），可以调 `pling.scopes.refresh()`
让注册表按当前几何重算活跃区域。

动作执行时默认就有「存在感」：`@plingjs/dom` 在**真正被操作的目标**上画光圈
（和点击 / 填值用的是同一个 `currentTarget`），最短停留 700ms，不挡操作、不进快照。
人工接力期间保持 waiting 形态一直亮着，直到用户完成：

```tsx
const upload = usePlingTool({
  id: "upload_invoice",
  desc: "上传发票",
  handoff: "请选择发票文件，然后点「我已完成」",
});
```

`handoff` 支持 `true` / 字符串简写，也支持 `{ reason, expect, steps, timeout }`；
有它时 `run` 不会执行，`confirm` 也不再单独询问。整个存在感可以一键关闭或换画法：

```tsx
createPling({ presence: false });                       // 关掉
createPling({ presence: { effect: "spotlight" } });      // 压暗其余部分
createPling({ presence: { render: (el, state) => node } }); // 自定义星星 / 气泡
```

React 的 L1 自动派生与 Vue 共用 `@plingjs/dom` 的同一套规则；入口打开 `derive` 即可，
列表行只需要 `usePlingRecord`，按钮不用逐个声明：

```tsx
const pling = createPling({ derive: { root: document.querySelector("#root")! } });
// <button aria-label="删除">×</button> → remove@t1
// <button aria-label="标记完成">✓</button> → complete@t1
```

React 的默认扫描范围是 `document.body`，建议用 `derive.root` 收紧到应用挂载点。
显式 `usePlingTool` 永远覆盖派生；`data-pling-ignore` 可整块排除；输入 / 选择 / 拖拽 / 上传不派生。

**当前边界（不要按 Vue 的完整能力面假设）**：React 已有元素动作、函数级工具、
悬浮问答入口、运行记录、记录、区域语义、只读状态视图、可见性 / 遮挡裁剪、存在感与 L1 自动派生。
`AgentPanel` 还没有。原生 JS 适配器见 §3.22。

> 案例：`cases/056-react-todo-basic`（显式声明）、`cases/057-react-todo-derived`（L1 派生）；
> 教程：`website/react/index.md`；
> API：`website/reference/react-adapter.md`。

### 3.22 原生 JS 项目怎么接（M4.3 声明闭环 + 问答入口）

没有 Vue / React 的页面不需要包装组件，也不需要改业务事件。元素挂载后显式调用：

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling();

pling.tool(document.querySelector("#save")!, {
  id: "save_draft",
  desc: "保存当前草稿",
});
```

按钮的点击原语会调用元素自己的 `click()`，所以原来的 `addEventListener("click", …)` 照常执行。
输入类必须声明 `fill`，它映射到共享 `type` 原语，原本的 `input` 监听会收到值：

```ts
pling.tool(input, {
  id: "composer_text",
  desc: "填写待办内容",
  action: "fill",
  params: [{ name: "text", label: "待办内容" }],
});
```

记录、区域与只读状态和另外两个适配器同义，只是调用方式变成显式函数：

```ts
pling.scope(list, { id: "todos", label: "待办列表", role: "list" });
pling.record(row, { data: todo, label: `待办：${todo.text}` });
pling.state("todo", () => ({ total: todos.length, remaining }), {
  description: "待办统计",
});
```

每个声明返回解绑函数。动态行卸载时先移出 DOM，再解绑动作 / 记录：

```ts
row.remove();
unbindRemove();
unbindRecord();
```

没有 DOM 元素的操作用 `pling.action({ id, desc, run, … })`。它和元素动作共用参数校验、
确认、钩子与执行流水线。

打开 L1 派生时，原生页面常见的「DOM 先存在、后声明」也能正确处理：`pling.tool` 会先让
派生器释放该元素，再登记显式动作，因此不会出现 `DUPLICATE_ACTION_ID`；解绑后如果元素仍在页面上，
派生器会重新接管。`data-pling-ignore` 仍然可以整块排除（案例的测试台就靠它）。

问答入口也只需一行。它复用 `@plingjs/agent` 的会话、模型配置、确认、人工接力、
运行记录和限额读数，原生侧只负责 DOM 渲染：

```ts
const pling = createPling({
  agent: { config: { limits: { maxTurns: 100 } } }, // demo 显式；生产默认 10
});

pling.dock({
  title: "Todo 助手",
  quick: ["新增一条「写周报」", "把「预约牙医」标记完成"],
});
```

浮窗右下角启动，包含「对话 / 运行」两个页签；动作参数不会刷在对话里，切页签时高度保持稳定。
`dock` 返回 `open / close / toggle / isOpen / destroy / runtime`，需要自定义入口时可读 `runtime`，
不要复制第二套循环。根节点带 `data-pling-ui`，L1 派生会跳过；`pling.destroy()` 会连同 dock 一起销毁。
真实上线时把 `baseUrl` 指向自己的薄 Node 层（案例用 Vite `/llm` 同源代理演示），业务与浮窗代码不变。

> 案例：`cases/058-vanilla-todo-basic`；教程：`website/vanilla/index.md`；
> API：`website/reference/vanilla-jquery-adapter.md`。浮窗的公开入口只有 `pling.dock()`；
> `createDock()` 需要内部 host，不属于公开 API。

### 3.23 跨适配器一致性（M4.4）

Vue / React / 原生 JS 只是三种写法，底下是同一套 `@plingjs/core` + `@plingjs/dom` +
`@plingjs/agent`。换框架可以换声明方式，但 agent 看到的世界不能变：

| 契约 | 三端必须一致 |
| --- | --- |
| 动作投影 | `id / primitive / description / kind / approval / params / fidelity / source / scope / scopePath / handoff / flowSteps / offscreen` |
| 记录投影 | 记录 id、字段、`recordIds`、总数；同名记录按 id 区分 |
| 动态列表 | 新增 / 删除 / 勾选后，动作与字段立即更新 |
| 错误 | `ACTION_NOT_FOUND` / `ACTION_UNAVAILABLE` / `INVALID_PARAMS` / `PERMISSION_DENIED` |
| 确认 | 危险动作产生同一条 `ConfirmRequest`；拒绝后业务数据不变 |
| 清理 | 卸载 / `destroy()` 后动作、记录、`data-pling-*` 标记全部消失 |
| 流式对话 | 增量只长一个气泡；`final` 替换；取消保留半句但不报假错 |

回归入口：

```bash
pnpm --filter @plingjs/case-059-cross-adapter-contract test
```

案例用同一份 Todo 数据分别挂载三端，再交给同一个 `createExecutor()` 执行；断言只比较
`projectSnapshot()` 的统一投影，不依赖各框架的面板 DOM。问答入口则注入一个受控 `Llm`，
手动触发增量、完成与取消。`createControlledLlm()` 属于案例工具，不是发布 API。

> 案例：`cases/059-cross-adapter-contract`；教程：`website/concepts/how-pling-works.md`。
> 这套测试保证共有语义，但不替代各适配器自己的细节测试（React StrictMode、Vue 指令更新、
> 原生 JS 解绑与派生让路）。混合框架页面见 §3.24；Shadow DOM 与同源 iframe 见 §3.28；
> 跨标签页 / 跨设备远程会话见 §3.27。

### 3.24 混合框架页面：一份页面运行时（M4.5）

一个页面里同时有 Vue、React 和原生 JS 时，如果每个适配器各建一份 registry，模型会看到三个
互不相干的世界，右下角也会出现三个各自为政的问答入口。M4.5 把页面级运行时抽出来：

```ts
import { createPling as createReactPling } from "@plingjs/react";
import { createPling as createVanillaPling, createPlingPage } from "@plingjs/vanilla";
import { createPling as createVuePling } from "@plingjs/vue";

const page = createPlingPage();

const vuePling = createVuePling({ shared: page });
const reactPling = createReactPling({ shared: page });
const vanillaPling = createVanillaPling({ shared: page });
```

`createPlingPage()` 只持有两样全页唯一的东西：

| 成员 | 作用 |
| --- | --- |
| `registry` | 动作、记录、区域与页面状态的唯一注册表 |
| `scopes` | 共享的可见性 / 遮挡判定与活跃区域 |
| `destroy()` | 停页面观察器并清空活跃区域；幂等 |

`createPlingPage` 由三个适配器包重新导出。`shared` 与 `registry` / `scopes` 互斥，冲突会直接抛错；
适配器 `destroy()` 只注销自己的声明，不销毁共享 scopes。正确顺序是先销毁岛与入口，最后
`page.destroy()`。

三个岛仍按原习惯声明：

| 框架 | 岛内写法 |
| --- | --- |
| Vue | `v-tool` / `v-record` / `v-scope`，照常 `app.use(vuePling.plugin)` |
| React | `usePlingTool` / `usePlingRecord` / `usePlingScope`，照常放在 `<PlingProvider>` 内 |
| 原生 JS | `pling.tool` / `record` / `scope`，卸载时调用返回的解绑函数 |

共享 registry 后，在任意一个适配器上挂一次 `dock()` / `<AgentDock>` 都能看到整页。建议一个页面
只挂一个入口；多个入口会各自维护历史与确认队列。

因为 id 写进同一份注册表，**完整动作 id 必须整页唯一**；跨岛重名会 fail-closed。想要各岛复用
`draft` / `submit` 这种局部名字，用 §3.25 的适配器级 `namespace`，不要在业务代码里手写前缀。
完整示例：`cases/060-mixed-framework-page`；对外教程：
`website/reference/continuity-and-projection.md`。

> 判据：同一文档里有多个框架适配器、又希望 Agent 把它们当一个页面操作时用它；纯 Vue / 纯 React /
> 纯原生 JS 仍用各自的 `createPling()`，不要为了“统一”引入页面运行时。

### 3.25 页面身份命名空间：同名动作 / 记录 / 区域 / 状态 / 反馈 / 指引目标，各归各岛（M4.6 + M4.8 + M4.9）

混合页面里最常见的冲突不是业务真的重名，而是每个岛都用了 `save` / `submit` / `draft` 这种
局部名字。与其让开发者逐个改成 `vue_save`、`react_submit`，不如把前缀放在**适配器**上：

```ts
const page = createPlingPage();

const vuePling = createVuePling({ shared: page, namespace: "vue" });
const reactPling = createReactPling({ shared: page, namespace: "react" });
const vanillaPling = createVanillaPling({ shared: page, namespace: "vanilla" });
```

岛内业务代码完全不变：

```ts
{ id: "draft", desc: "填写内容", action: "fill" }
{ id: "submit", desc: "提交内容" }
```

模型看到的是完整身份：

```text
vue/draft
vue/submit
vue/inbox
vue/item-1
vue/summary
vue/required
vue/focus
vue/remove@vue/item-1
react/draft
react/submit
vanilla/draft
vanilla/submit
```

规则：

| 规则 | 结果 |
| --- | --- |
| 经该适配器注册的动作 / 记录 / 区域 / 状态 key / 反馈 id / 指引目标 | 自动加 `<namespace>/` 前缀 |
| 行内动作里的记录引用 | 动作头与记录引用分别补全：`remove@item-1` → `vue/remove@vue/item-1` |
| id 里已经有 `/` | 视为完整 id，不再加前缀（跨岛显式引用） |
| `pling_resume_flow` | 保留固定 id，续跑仍能被执行器接管 |
| 复合动作 `steps[].action` | 绑定时固化为完整 id，dock 挂在哪个岛都不会跑错 |
| `handoff.steps[].highlight` | 绑定时固化为完整指引目标 / 动作 id：`focus` → `vue/focus` |
| 区域探索动作 / 父区域 / `resolveScope` | 同样补全；DOM 的 `data-pling-scope` / `data-pling-record` 也是完整 id |
| `namespace` 格式 | 字母或数字开头，只允许字母 / 数字 / `_` / `-`；非法值创建时直接报错 |

反馈的 `scope` 会同步补全；去重键按 `scope + field + severity + message` 计算，因此两个岛显示
同一句话时不会互相吞掉。显式 `v-feedback` 与同一元素上的 ARIA 自动收集撞车时，显式声明优先。

查询时，适配器实例知道自己的命名空间，所以本地名字会自动补全：

```ts
vuePling.registry.get("draft")?.descriptor.id; // "vue/draft"
page.registry.get("draft");                    // undefined：页面级只认完整 id
page.registry.get("vue/draft");                // Binding
page.registry.markGuideTarget("vue/focus", "waiting"); // true
```

命名空间只改**进入 registry / 模型快照的那份身份**，不碰业务数据、元素的点击 / 输入处理。
它解决的是“同一个局部名字在不同岛里重复”，不是“业务主键可以随便编”。记录仍然要用稳定业务 id
（只是同一个 `item-1` 可以在三个岛各存一份），区域仍然要有清晰 label。

完整示例：`cases/061-mixed-framework-namespaces`（动作）、
`cases/063-mixed-framework-key-namespaces`（记录 / 区域 / 状态 key）、
`cases/064-vue-feedback-guide-namespaces`（反馈 / 指引目标 / handoff 高亮）；对外教程：
`website/reference/continuity-and-projection.md`。

### 3.26 MPA 整页导航：把任务接到下一个 document（M4.7）

SPA 路由切换不会销毁 document；传统多页应用点一个链接就整页卸载，注册表、会话、历史全部清零。
`continuity` 用同标签页的 `sessionStorage` 保存一份**有界任务检查点**，让下一个同源
document 接上：

```ts
const pling = createPling({
  agent: {
    continuity: {
      resume: "auto",                        // 新 document 自动续跑
      returnOnDone: true,                    // 恢复任务完成后回到开始页
    },
    config: { limits: { maxTurns: 100 } },   // demo；生产默认 10
  },
});
pling.registry.setPage({ path: location.pathname, title: document.title });
pling.dock();
```

每个页面仍然要重新声明自己的 `tool` / `record` / `scope` / `state`。连续性只接**任务**，
不复制 DOM、元素引用或注册表。

| 内容 | 是否恢复 |
| --- | --- |
| 目标 `goal`、最近对话 / 事件、历史摘要 | ✅ |
| 上一页的页面身份 | ✅（只读） |
| 本页动作、DOM、元素引用 | ❌ 新 document 重新声明 |
| 待确认审批、人工接力 | ❌ 必须重新发起、重新确认 |
| 敏感真值 | ❌ 落盘前换回 `{{p:...}}` 代号 |
| 恢复后自动发起任务 | 可配：默认 `ask`；`auto` 发受控「继续」消息，危险动作仍需确认 |
| 任务开始页 `startPage` | ✅ 首次发送时记录；供 `returnOnDone` 返回 |

三条生效条件：同标签页、同 origin、同一个 `key`（默认 `pling:continuity`）。默认保留 2 小时、
最近 20 条消息 / 60 条事件，单条 4000 字符。

**导航截断**：如果页面在 tool call 执行期间卸载，历史里会留下 `assistant(toolCalls)` 但没有
`role=tool`。恢复时会补一条 `(The page navigated or unmounted while the action was running, so the
result of this step is unknown. Inspect the current page first and do not assume the action succeeded.)`
的 tool 结果，而不是伪造成功，也不会让下一次请求因配对断裂被服务端拒绝。

**恢复策略**：`resume` 三选一，默认 `"ask"`。

```ts
continuity: { resume: "auto" }   // 恢复后自动发一条受控「继续」消息
```

- `"ask"`：显示「继续上次任务」，用户点了才发消息（默认，最安全）；
- `"auto"`：就绪后自动发送一次「先观察新页面再继续」的消息；它不是直接执行动作，模型仍要重新选动作，
  危险动作仍走确认闸门；
- `"off"`：只恢复上下文，不显示入口、不自动发送，由自定义 UI 接管。

原生 / Vue / React 三端浮窗共用 `runtime.continuity`。自动续跑用
`claimAutoResume()` 保证一个入口只消费一次，界面重渲染不会重复发送；`ask` / `auto` 都在对话顶部显示
上次目标与「结果未知」提示，`off` 不显示。「忽略」等价于 `session.reset()`。

**完成后返回**：`returnOnDone` 默认关闭，和 `resume` 分开配置：

```ts
continuity: {
  resume: "auto",                 // 也可以保持 ask，由用户点继续
  returnOnDone: true,             // 回到首次 send() 时的页面
}

continuity: {
  returnOnDone: { to: "/orders", delayMs: 800 }, // 显式同源地址 / 延迟
}
```

| 值 | 行为 |
| --- | --- |
| `false` / 不传 | 不自动返回（默认） |
| `true` | 回到任务开始页 `startPage` |
| `string` | 回到这个同源地址 |
| `{ to?, delayMs? }` | 显式地址 / 延迟；默认 500ms，限制 0–5000ms |

只有「从检查点恢复的 active 任务」产生 `final` 后才返回；失败、取消、达到轮数上限但没有 `final`
都不返回。每次 document / 会话最多返回一次；恢复页上新起的任务不会触发旧任务返回。导航层还会做
同源校验，跨源 / `javascript:` / 空地址拒绝；默认 `location.replace()`，避免历史回退环。
测试和自定义宿主可在三端浮窗注入 `navigate`，普通业务不用传。

**敏感值跨 document 的边界**：落盘的是本页 vault 生成的代号。新 document 的 vault 盐不同，
旧代号无法解析成真值；模型若把它塞进参数，执行器按「未知 token」fail-closed。这是刻意的安全取舍，
新页面应重新暴露自己的代号。

**自定义存储**：`continuity: { store }` 接受同步的 `load / save / clear`；企业可以换加密缓存，
框架不引入后端。存储不可用（隐私模式 / 配额）时自动退化成「这一页不续接」，不影响业务。

**业务数据不是检查点**：业务自己的列表、草稿、详情仍按原方式跨页保存。案例 062 里
`sessionStorage["case062:customers"]` 与 `sessionStorage["pling:continuity"]` 是两套数据；
清掉 agent 检查点不会丢业务数据。

完整示例：`cases/062-mpa-continuity`；对外教程：`website/concepts/task-continuity-across-pages-and-tabs.md`；
API：`website/reference/continuity-and-projection.md`。

### 3.27 跨上下文续接：检查点 + 执行租约（M4.11）

同一个应用开两个标签页时，任务可能正在 A 里跑，用户却想在 B 里接着做。只复制检查点不够：
两个标签页都会以为自己该继续，结果重复点击、重复提交。所以要再加一层**执行租约**：

```text
检查点 = 任务做到哪
租约   = 现在谁有权继续
```

```ts
const pling = createPling({
  agent: {
    continuity: {
      scope: "browser",
      leaseTtlMs: 30_000,  // owner 每 1/3 TTL 续租
      takeover: "manual",  // 默认；必须由用户显式接管
    },
    config: { limits: { maxTurns: 100 } }, // demo；生产默认 10
  },
});
pling.dock();
```

内置浮窗会出现第三个页签「任务」：

| 操作 | 结果 |
| --- | --- |
| 跟随 | 只读接上检查点；直接发送新目标会 fork 出一条独立任务 |
| 接管 | 原子抢占租约；旧 owner 立即失权、abort、停止写检查点 |
| 分叉 | 新 `sessionId` / 新租约；复制有界历史，源任务完全不受影响 |
| 已完成任务 | 只能跟随；跟随完成后可直接输入新任务，另起一个共享任务 |

同一任务同一时刻最多一个 owner，follower 可以很多。`takeover: "off"` 会连手动接管也关闭。
默认浏览器实现用 `localStorage` 保存检查点、`BroadcastChannel` 广播变化、Web Locks 保证
`create / claim / renew / release / compareAndSwap` 单写；缺 Web Locks 或存储不可用时
**fail-closed**，不会假装取得租约。

检查点写回不是「后写覆盖」：每次都用 `compareAndSwap(expectedRevision)`，版本冲突返回
`REVISION_CONFLICT`，不会覆盖另一个标签页刚写的内容。

**失权立即停**：旧 owner 收到租约变化后 abort 当前模型请求、清空确认与人工接力队列、
停止写检查点，并在事件流补一条 `notice`。不是跑完当前动作再说。用户主动点「停止」
则立即释放租约（任务变 `suspended`），其他标签页不必等 TTL；本页再次发送会重新认领同一任务。

恢复边界和 MPA 一致：只恢复目标 / 对话 / 事件 / 历史 / 页面身份 / 开始页；
不恢复 DOM、元素引用、滚动位置、审批、人工接力、敏感真值与动作执行权。新 owner 使用
**自己的** registry / executor，必须重新观察当前页面。fork 是另一条任务：它只读取源检查点，
分配新 `sessionId`，绝不改写源任务的 owner、revision 或租约；接管才是换 owner。

换设备时把 `scope` 改成 `"remote"`，显式注入宿主裁决的 authority：

```ts
continuity: {
  scope: "remote",
  authority: createHttpContinuityAuthority({ baseUrl: "/pling/continuity" }),
  leaseTtlMs: 30_000,
  takeover: "manual",
}
```

`remote` 缺少 `authority` 会直接报错。HTTP 客户端只映射 `ContinuityAuthority` 契约；
服务端必须从已认证会话取 `userId`，用服务端时间与事务原子裁决 `claim / renew / compareAndSwap`。
SSE 只广播租约 / revision 元数据，通知丢失时下一次 HTTP 校验仍会 fail-closed。
浏览器 authority 与 Web handler 由 `@plingjs/continuity-http` 提供；主入口不含数据库、SSO 或 UI，
企业实现 `ContinuityBackend` / `ContinuityIdentity` 两个 port。`@plingjs/continuity-http/testing`
同时导出内存后端与后端一致性套件，内存实现只用于测试与本地演示。生产适配器应通过
`assertContinuityBackendConformance()`，再接入真实 SSO；案例 070 给出了 Postgres 事务参考。
完整接线见 `cases/069-cross-device-continuity`，生产存储见 `cases/070-node-continuity-postgres`。

```ts
const tasks = await runtime.continuity.tasks();
await runtime.continuity.follow(tasks[0].sessionId);
await runtime.continuity.takeover(tasks[0].sessionId);
await runtime.continuity.fork(tasks[0].sessionId, { goal: "换一个方案" });
runtime.continuity.role;       // owner | follower | unowned
runtime.continuity.leaseLost;  // 因接管 / 过期失权
runtime.continuity.completed;  // 当前任务已收口，可直接开新任务
```

完整示例：`cases/067-cross-tab-continuity`（跟随 / 接管）、`cases/068-cross-tab-fork`（分叉）、
`cases/069-cross-device-continuity`（跨设备 remote authority）、
`cases/070-node-continuity-postgres`（Postgres 事务后端 + 一致性套件）；对外教程：
`website/concepts/task-continuity-across-pages-and-tabs.md`；API：`website/reference/continuity-and-projection.md`。

### 3.28 Shadow DOM 与同源 iframe：把页面世界投影过边界（M4.10）

Shadow DOM 和 iframe 不是同一种边界：

- **open Shadow DOM**：元素仍在当前 document，只是 `closest` / `contains` /
  `querySelectorAll` 停在 shadow root；
- **同源 iframe**：是另一份 document，DOM API 完全不会跨过去；
- **closed shadow root / 跨域 iframe**：框架读不到，不兜底。

#### Shadow DOM：声明不用搬家

宿主在 light DOM 声明区域，shadow 内部照常写 `v-tool`：

```vue
<section v-scope="{ id: 'review', label: 'Shadow 审核区' }">
  <div ref="host"></div>
</section>
```

```ts
const page = createPlingPage();
const host = createPling({ shared: page, namespace: "page" });
const shadow = createPling({ shared: page, namespace: "shadow" });

onMounted(() => {
  const root = hostEl.value!.attachShadow({ mode: "open" });
  const mountPoint = document.createElement("div");
  root.append(mountPoint);

  const app = createApp(ReviewForm);
  app.use(shadow.plugin);
  app.mount(mountPoint);
});
```

```vue
<input v-tool="{ id: 'draft', desc: '填写审核意见' }" />
<button v-tool="{ id: 'submit', desc: '提交审核意见' }">提交</button>
```

最终动作是 `shadow/draft` / `shadow/submit`，区域继承宿主上的 `shadow/review`。
框架补的是组合树：`closestComposed()` 跨 shadow 找祖先，`containsComposed()` 判断包含，
`queryAllComposed()` 扫描 open shadow root，`elementFromPointComposed()` 做命中测试。

**规则**：宿主区域由声明它的适配器拥有，shadow 内部只继承；同名动作继续用 `namespace` 区分。

#### 同源 iframe：显式共享一份运行时

父页面点名共享：

```ts
const page = createPlingPage();
const host = createPling({ shared: page, namespace: "page" });

onMounted(() => {
  if (frame.value) unshare = sharePlingPageWithFrame(frame.value, page);
});
```

子页面等共享完成再挂载：

```ts
const page = await waitForPlingPageFromParent({ timeoutMs: 10_000 });
const framePling = createPling({ shared: page, namespace: "frame" });

const app = createApp(FrameRoot);
app.use(framePling.plugin);
app.mount("#frame-app");
```

业务声明仍然只有原来的 `v-scope` / `v-tool`。父执行器可以直接调用 `frame/draft` /
`frame/submit`；两个 document 共享 registry 与 scopes，但 DOM、生命周期、MutationObserver
仍各归各的。

框架自动处理：

- 矩形与点坐标逐层投影到顶层视口；
- 可见性、容器裁剪、遮挡命中按投影后的位置判断；
- `scrollElementIntoView()` 先滚外层 iframe，再滚目标；
- 存在感 overlay 按投影矩形绘制。

**页面身份**：嵌套窗口默认不接管 page tracker；同一个 registry 也只允许第一个页面跟踪器写入。
子 iframe 不会把 `/frame.html` 覆盖到父页面，销毁时也不会清空父页面身份。确实要子页面提供身份时，
显式传 `page: { ... }`。

#### 安全边界

`sharePlingPageWithFrame()` 共享的是内存对象，**不是权限隔离**。只对你信任的同源页面调用；
跨域 iframe 不读取、不合并，第三方 Agent 仍应走 Surface。框架不会自动扫描页面里的所有 iframe。

#### 已知限制

- closed shadow root 不穿透；
- 跨域 iframe 不合并；
- 坐标投影支持平移 / 缩放，不覆盖旋转 / 3D transform；
- iframe 内由其它脚本触发的滚动事件不冒泡到父窗口（框架自己发起的跨层滚动会登记）；
- 每个 document 的 L1 派生、ARIA 自动收集与 MutationObserver 独立运行。

完整示例：`cases/065-vue-shadow-dom-projection`、`cases/066-vue-iframe-projection`；
对外教程：`website/concepts/projection-shadow-dom-and-iframes.md`；API：`website/reference/continuity-and-projection.md`；
设计边界：`docs/PROJECTION-01.md`。

### 3.29 从结果开始：引导任务（任务层）

空白聊天框要求用户先学会写提示词；但预约台、客服后台和运营系统里的用户，通常只知道
“我要给这位学员续一张会员卡”，不知道该调用哪个动作，也不该被要求填写内部 id。

引导任务（Guided Tasks）把常见业务结果描述成**目标 + 约束 + 工作记忆**：应用给出任务名称、
完成条件和边界，收集此刻仍缺失或需要人决定的内容，最后调用已经注册的动作并报告发生了什么。
确定性 `steps` 仍可用于稳定的业务写入，但对话不按字段清单机械推进；模型要先理解用户这一轮
是在提问、补充、修正、委托、暂停还是放弃。它解决的是“用户意图 → 字段与引用 → 可解释执行 →
结果”的组织问题，不是第二个 Agent，也不是第二套执行器。

**定义一次，界面与 Agent 共用**：

```ts
import { createTaskController } from "@plingjs/agent";

const tasks = createTaskController({
  invoke: (action, args) => executor.execute(action, JSON.stringify(args)),
});

tasks.register({
  id: "student.cards",
  title: "查看学员会员卡",
  description: "按姓名或手机号找到学员，再读取会员卡。",
  objective: "帮用户找到正确学员并看到其可用会员卡，而不是盘问内部 id。",
  constraints: ["重名时必须让用户明确选择", "只读查询，不修改账户"],
  successCriteria: ["返回的是用户确认的那名学员", "会员卡状态来自业务查询"],
  risk: "read",
  fields: [{
    name: "studentId",
    label: "学员",
    type: "lookup",
    minChars: 2,
    searchAction: "search_students",
    recommended: "student_li_na",
    lookup: (query) => businessApi.searchStudents(query),
  }],
  steps: [{
    label: "读取会员卡",
    action: "get_student_cards",
    args: (values) => ({ studentId: values.studentId }),
  }],
});
```

`TaskDefinition` 只描述任务，不执行 DOM，也不批准任何东西。`objective` 是目标，`constraints`
是模型必须守住的边界，`successCriteria` 是可观察的完成条件；`fields` 是当前工作记忆，不是
必须逐项问完的脚本。`steps` 存在时，业务写入可以确定性执行；没有 `steps` 时用 `prompt` /
`prompt(values)` 进入 Agent 模式，控制器只生成提示词，交给现有助手会话处理。`invoke` 由宿主
注入：可以接现有 executor、受治理的 Surface，或应用自己的业务服务；但必须保留原有校验、
幂等、审批与审计，不能用任务层绕过。

任务 active 后，模型通过 `pling_update_task` 写工作记忆；它只能更新当前任务、声明过的字段，
并拒绝 `agentWritable: false` 的页面专属字段。`TaskField.recommended` 只是用户明确委托时的
建议值，不会自动写入。用户的问句、模糊修正、暂停和放弃优先于“下一个字段”。工作记忆变化可
同步回页面表单，但真正的业务写入仍然只走 `create_course` 一类动作、执行器、确认与回读。

字段约束（`min` / `max` / `minLength` / `maxLength` / `pattern` / `validate(value, values)`）
在模型值写入任务快照之前执行；任一项失败时整次更新都不落地，页面不会出现半截状态。页面还可以
声明四个页面控制的窄工具：`pling_focus_field`（定位，不写值）、`pling_review_task`（只读核对）、
`pling_propose_save`（只打开确认）和 `pling_cancel_task`（结束引导）。它们只在 `guide.agent`
显式声明对应命令时出现，缺失时返回 `ACTION_UNAVAILABLE` 而不是空动作；`pling_propose_save`
永远不执行保存，确认仍然只属于人。

**字段只收集人的决定**。当前店铺、操作人、时间、租户等由会话或服务端推导，不做成字段。
引用按来源拆成四种：

| 来源 | 例子 | 做法 |
| --- | --- | --- |
| 页面已经选中 | 课表行、详情页里的订单 | `TaskBinding`，不传 id 字段 |
| 小型封闭集合 | 老师、会员卡模板 | `values: TaskChoice[]` |
| 大集合 | 学员、课程 | `lookup` 搜索 |
| 服务端事实 | shopId、operatorId、创建时间 | 服务端推导，不进表单 |

大集合用 `lookup(query, { signal })`，界面与助手共用同一份搜索实现；`searchAction` 指定暴露给
模型的只读动作 id，`minChars` 约束界面与动作的最短查询。`registerTaskLookupActions` 会把这些
字段注册成 `search_<name>`（或指定 id）的窄范围只读动作，返回最多 50 个候选。它只查，不写，
也不会跳过后续写操作的权限检查。

```ts
import { registerTaskLookupActions } from "@plingjs/vanilla";

const off = registerTaskLookupActions(
  { registry: pling.registry, warn: console.warn },
  tasks.list(),
  { maxResults: 8 },
);
```

**行级任务绑定当前记录**。当任务只对某一条记录成立时，用 `requiresRecord: true` 声明；记录通过
`start(id, values, binding)` 或任务卡片的 `open(taskId, values, binding)` 传入。它属于页面事实，
不是用户字段，也不是授权凭证：

```ts
tasks.register({
  id: "lesson.note",
  title: "写课程备注",
  requiresRecord: true,
  fields: [{ name: "note", label: "备注", type: "textarea" }],
  steps: [{
    label: "保存备注",
    action: "update_lesson_note",
    args: (values, binding) => ({
      lessonId: binding.record?.id,
      note: values.note,
    }),
  }],
});

tasks.start("lesson.note", {}, {
  record: { id: lesson.id, label: `${lesson.course} · ${lesson.date}` },
});
```

没有非空 `binding.record.id` 时，`start()` 直接拒绝。通用任务列表仍可展示这类任务的说明与入口，
但应标记“请从记录行打开”，不能启动一个没有上下文的空运行。绑定只说明“操作哪条记录”；服务端
仍要重新解析引用，并校验归属、作用域与写权限。

**运行状态必须能解释“现在怎么样了”**：

| 状态 | 含义 | 下一步 |
| --- | --- | --- |
| `collecting` | 还缺必填字段 | 补值；此时不能执行 |
| `ready` | 字段已齐 | 由用户开始 |
| `planned` | 执行顺序已冻结 | 可能等待任务级确认 |
| `running` | 正在调用某一步 | 等待或取消 |
| `waiting` | 在等确认或人工接力 | `waitingFor: "confirmation" \| "handoff"` |
| `verifying` | 动作已返回，正在核对结果 | 等待回读或业务验证 |
| `done` / `failed` / `cancelled` | 终态 | 查看结果或重新开始 |

`TaskRunSnapshot` 带当前字段、绑定、每一步的状态与结果、错误和 `startedAt` / `finishedAt`。
字段值一变就更新快照，宿主订阅 `controller.subscribe()` 即可渲染；执行开始后字段冻结。
可选步骤失败会标成 `skipped` 并保留错误，但不阻断后续步骤；必需步骤失败则整条运行进入
`failed`。`cancel()` 会中止正在进行的调用，不能把取消报告成成功。

任务级确认与动作审批是两道独立的门：`confirm: true | "always"` 让整条计划先进入
`waitingFor: "confirmation"`，用户确认后再继续；每个动作自己的风险、审批、作用域和审计
仍然照常执行。任务确认不能批准一个执行器本来就会拒绝的动作。`handoff` 步骤则进入
`waitingFor: "handoff"`，由页面或真人完成；长执行桥还可以用
`context.report("running" | "waiting" | "verifying", waitingFor?)` 上报子状态。

**任务渲染不拥有执行逻辑**。`@plingjs/vanilla` 提供两种参考外观：`createTaskPanel()` 是独立
任务工作区，`createTaskCard()` 是放进助手对话的卡片。两者共用同一个 `TaskController`，字段、
查找、执行、确认和失败处理只有一套。

```ts
import { createTaskCard } from "@plingjs/vanilla";

const card = createTaskCard(tasks, {
  locale: "zh-CN",
  catalog: false,
  onPrompt: (prompt) => pling.ask(prompt),
  onComplete: (snapshot) => console.log(snapshot.status),
});

pling.dock({ layout: "sidebar", sidebarMode: "fused", defaultOpen: true, task: card.element });
card.open("lesson.note", {}, {
  record: { id: lesson.id, label: `${lesson.course} · ${lesson.date}` },
});
```

`catalog: false` 让常用任务不长期占用聊天空间；页面按钮或表格行动作调用 `card.open(...)` 时再
展开，`setCatalog(false)` 同样只隐藏目录，不会关掉进行中的任务或丢掉已填内容。卡片负责字段、
lookup 候选、步骤进度、确认、错误与结果摘要。

Vue / React / Vue 2 适配器复用同一个 `TaskController`。Vue 用 `AgentTaskCard` 加 `AgentDock`
的 `#task` 插槽，React 用 `AgentTaskCard` 加 `task` 属性，Vue 2 与原生 JS 把 `card.element`
传给 `pling.dock({ task })`。普通界面只显示 `label` / `summary` 等人话，动作 id、参数和堆栈
留在调试面板。

**写入后必须回读**。任务成功不等于 HTTP 200：如果业务允许，最后一步应通过现有 `expect`、
刷新或业务查询确认目标真的变了。所谓“API 与 UI 双执行”也不是随意 `fetch`：查询优先窄范围
只读 API，写入优先业务服务，视觉、上传、验证码和拖拽继续走 UI；同一条任务可以先把一步接
UI，稳定后再换成 API，而任务定义与模型契约不变。

Surface 的 `tasks` 描述是给外部 Agent 看的地图，不是钥匙。它可以帮助第三方理解哪些
capability 配合完成一件事，但 `invoke` 仍要经过现有暴露清单、会话作用域、审批与审计；
增加一条 task 描述不会新增任何能力。

当前边界：一个运行只绑定一条记录；步骤结果还不能作为后续参数的计算来源；多记录与批量绑定
尚未定义。真需要批量时，先在业务服务里做预检、幂等与逐项结果，不要把多条 id 塞进隐藏字段。

完整示例：`examples/demos/course-workspace`、`…-vue3`、`…-react`、`…-react16`、`…-vue2`；
对外教程：`website/concepts/tasks-references-and-guided-execution.md`；API：
`website/reference/guided-task-api.md`；设计边界：`docs/TASK-01.md`。

> 判据：用户目标稳定、步骤可预先描述、又需要少量人工决定或记录绑定时，用任务层；
> 开放式调查、跨系统的模糊规划仍交给 Agent。两者共用同一套动作与权限，不互相取代。

---

## 4. 让模型「找得到」：可见性、作用域、可用性

模型的世界观只有**快照**：没进快照 = 它认为不存在。所以框架要主动帮它回答三个问题。

### 4.1 此刻看不见的元素，自动不进快照

`v-tool` 挂上之后，框架会自动跟踪这个元素：**在不在视口里**、**此刻能不能用**。三种去向：

| 状态 | 去哪里 | 模型看到的 |
| --- | --- | --- |
| 在视口里 + 可用 | `## Available actions on this page` | 正常一条：`- composer_submit (click / write) 把输入框里的内容加进待办列表`；同类行内动作会折叠成一行 `- remove(record) (…) 删除待办「{record}」`（3.6） |
| 可用，但滚出视口（**行内动作**） | 不进 `actions`，进 `offscreenRecordActions`，**计入总数** | 折叠模板仍覆盖它；模型填 `record` 即可，执行前自动滚动（3.17） |
| 可用，但滚出视口（其他动作 / 区域不活跃） | 不进清单，但**计入总数** | `(N more actions are not listed…)` —— 它知道「还有」，会用探索动作把内容滚回来 |
| 在视口里，但此刻**不可用**（`disabled` / 被弹窗盖住 / 前置条件不满足） | `## Actions that exist but are unavailable right now`，**带原因** | 见下 |

```
## Actions that exist but are unavailable right now
- composer_submit: 元素被禁用（disabled） (把输入框里的内容加进待办列表（输入框为空时不可用）)
```

原因文案由框架统一生成：`被 X盖住` / `被 X禁用` / `被 X隐藏`。**原因就是模型下一步该做的事**。
如果原生 `disabled` / `inert` / 遮挡 与开发者写的 `available` 字符串同时存在，框架会把两层原因
合成一句一起交给模型（例如上面这条）：硬事实不能丢，业务前置条件也不能被覆盖。

> 框架自己的界面（`<AgentDock>` / `<AgentPanel>`，带 `data-pling-ui`）**不算遮挡**：
> 它压在页面目标上时，agent 仍然可以操作目标 —— 否则它会被自己的聊天窗挡住而永远做不完。
（「先选中一行」「先清空筛选」「先关掉弹窗」）；`available` 里返回的字符串会原样出现在这里。
同形状的不可用动作只列第一个（42 行列表能产生 42 条一模一样的原因，全列出来只费 token 不长脑子）。

### 4.2 大列表用 `v-scope` 划区域

```vue
<div class="table-wrap" v-scope="{ id: 'orders', label: '订单列表', role: 'list',
                                   description: '每行一张订单；行内动作只对可见行开放' }">
  <!-- 这一片里的 v-tool / v-record 自动继承 scope = orders -->
</div>
```

一个 `v-scope` 同时给你三样东西：

1. **裁剪**：区域滚出视口时，普通动作不进 `actions`；行内动作若指向活跃记录，则进入
   `offscreenRecordActions` 并保留可引用的 `record` 身份（3.17），其余动作仍靠探索动作带回可见区；
2. **探索动作**（自动生成，只在需要时出现）：

| 动作 id | 什么时候可用 | 干什么 |
| --- | --- | --- |
| `pling_reveal_<区域>` | 区域不在视口内 | 把页面滚到该区域 |
| `pling_scroll_<区域>` | 区域内还有没展示出来的内容 | 滚动容器看更多 |

3. **收敛**：配合搜索 / 筛选，模型可以「先缩小范围，再动手」，而不是面对 42 行的清单瞎猜。

#### 4.2.1 区域语义：让模型先看懂页面

动作清单是扁平的。两个按钮都叫「确认」时，只靠 `desc` 区分很容易选错。
人不是这样看页面的：人先看“这块是工具栏、那块是弹窗”，再在相关区域里找按钮。
`v-scope` 的 `role` / `description` 就是把这层结构交给模型：

```vue
<section v-scope="{ id: 'orders_admin', label: '订单后台', role: 'page',
                    description: '管理订单的主页面' }">
  <p v-scope="{ id: 'filters', label: '筛选与工具栏', role: 'toolbar',
                description: '搜索、筛选、排序、导出' }">…</p>
  <div v-scope="{ id: 'orders', label: '订单列表', role: 'list',
                  description: '每行一张订单' }">…</div>
</section>

<!-- 弹窗被 Teleport 到 body 时，DOM 里没有页面祖先：显式写 parent -->
<div v-scope="{ id: 'edit_dialog', label: '编辑订单弹窗', role: 'dialog',
                parent: 'orders_admin', description: '修改当前订单的备注' }">…</div>
```

框架会自动做三件事：

1. 按 DOM 层级还原区域树（`parent` / `depth`），按页面顺序排序（`order`）；
2. 在系统上下文里插入 `Page structure` 段（角色 + 名称 + 说明 + 是否在视口内 + 动作数）；
3. 给每条动作的标签加上从外到内的路径：`region:订单后台 / 筛选与工具栏`。

```text
## Page structure (regions)
- page "订单后台" (orders_admin): 管理订单的主页面; in viewport
  - toolbar "筛选与工具栏" (filters): 搜索、筛选、排序、导出; in viewport; actions 6/6
  - list "订单列表" (orders): 每行一张订单; in viewport; actions 16/16
```

`role` 可选值：`page` / `header` / `nav` / `main` / `aside` / `section` / `form` /
`dialog` / `toolbar` / `list` / `footer`。它**只影响描述与排序，不参与权限**：
能不能点仍由 `kind` / `confirm` / `available` 决定。完整案例见 `cases/026-vue-regions`。

> 两个探索动作只做「滚一屏」——它们不知道你的列表多高、更不知道模型想去哪一条。
> 要「滚到第 N 条」这类精确跳转，**业务自己给一条带 `position` 的动作**更便宜
> （一条动作管全部，和 §3.5 的「挪到第 N 位」同一个道理），见 §3.9 的案例。

### 4.3 业务前置条件用 `available`

元素在、能点，但此刻**不该点**时，别用 `v-if` 藏起来（藏起来模型就以为没这功能），
而是声明一个原因：

```vue
<!-- 注意：模板里的 ref 是**自动解包**的，所以读 `selected.length` 而不是 `selected.value.length` -->
<button :disabled="!selected.length"
  v-tool="{ id: 'batch_approve', desc: '批量审批选中的订单',
            available: () => (selected.length ? true : '先选中至少一条订单') }">
```

三种返回值：`true` 可用 / `false` 不可用（原因默认「当前不满足这个动作的前置条件」）/
**字符串**（这个字符串就是原因，会原样给模型）。模型读了原因才知道先做什么。

按钮同时写了 `:disabled` 和返回字符串的 `available` 时，两条原因会合并；这适合
「对真人保持原生禁用，同时告诉 Agent 先完成哪一步」的表单。案例：`cases/047-vue-onboarding-wizard`。

> 经验：`desc` 决定模型**想不想**点它，`available` 决定模型**为什么点不动**。
> 两样都写，模型就不会在「做不到」上绕圈。

---

## 5. `v-record`：让模型「读得到」

### 5.1 为什么需要（非常重要）

动作是**元素级**的：6 条待办就有 30 个行内 id（6 行 × 5 个动作），全页 40 个；42 行订单 = 126 个。
「同类动作会折叠成模板」（3.6）解决的是一半 —— 数量从 `O(行 × 动作)` 降到 `O(动作)`，不再撑爆。
但另一半只有 `v-record` 能解决：折叠之前模型**读不到字段**，
它知道有 `remove@t4`，却不知道 t4 是「给猫买猫粮」、还没完成。

于是它只能照着清单点名（「删第四条」），而人说的话几乎都是**基于数据**的
（「把优先级最高的一件事标记完成」「把『给猫买猫粮』改成高优先级」）。

`v-record` 把「一行」升级成一等公民：读（字段）与写（行内动作）就对称了 ——
行数据里的 id（`t1` / `t4`）**正是**折叠模板那个 `record` 参数要填的值（3.6）：

```
## Records on this page (6 total, showing 6)
Row actions are folded by type: pass a row id as the record argument (for example, record: t1 acts on the row with id t1).
- 1. t1: 内容 读完《设计数据密集型应用》第 3 章; 已完成 false; 优先级 高
- 4. t4: 内容 给猫买猫粮; 已完成 false; 优先级 低
```

行首的 **`1.` `4.` 是序号**，跟着「列出来的顺序」走（被预算挤掉的行不占号）——
位置类参数（3.5 的「挪到第 3 位」）靠它才可靠：让模型自己数 `-` 有几个，是在赌它数得对。

### 5.2 两种写法

```vue
<!-- 傻瓜式：id 取 row.id（没有就找 row.key），其余字段整行读进去 -->
<li v-for="todo in todos" :key="todo.id" v-record="todo">

<!-- 灵活：挑字段 / 换主键 / 给模型一句说明 -->
<li v-for="todo in todos" :key="todo.id"
    v-record="{ data: todo, id: todo.code, label: `待办 ${todo.code}`,
                fields: { 内容: todo.text, 已完成: todo.done } }">
```

判据：**值里有没有 `data` 键**。有 = 完整写法。

**Todo 案例里用的是完整写法**，只为挑字段：

```vue
<li v-record="{ data: todo,
                fields: { 内容: todo.text, 已完成: todo.done, 优先级: PRIORITY_LABEL[todo.priority] } }">
```

`todo` 上还有 `createdAt`，整行读进去模型也能用，但它占 token 却几乎不参与判断。挑字段的判据一句话：
**这个字段会不会改变「该点哪个动作」？会就列。**

### 5.3 四个必须知道的特性

| 特性 | 说明 |
| --- | --- |
| **实时读** | 登记的是引用，字段在组装快照时才读。勾选 / 改优先级 / 编辑文本后，模型看到的就是新值 |
| **顺序 = 页面顺序** | 适配器报「这一行在 DOM 里排第几」，快照按它排。模型说「第一条是 X」，用户看到的第一条就是 X |
| **有界 + 报数** | 默认最多 30 条进快照，字段最多 12 个键 / 120 字；超出只报数（`（还有 N 条没有列出…）`） |
| **id 索引独立于字段预算** | `recordIds` 默认最多 200 条，不受 `maxRecords` 影响；滚在视口外的行仍可被 `record` 引用（3.17） |
| **跟着元素走** | 搜索 / 筛选把行从 DOM 里拿掉，这行数据也不进快照 —— 模型看到的是**此刻这一页** |
| **行内动作的「钥匙」** | 这一行的 id 就是折叠模板 `record` 参数要填的值（3.6）；没有 `v-record` 的行不折叠，模型只能退回点名 id |
| **同一行可以登记多次** | 列表行和详情区都写 `v-record` 是合法用法：快照取第一份，第一份随元素卸载后下一份接棒（归档 / 删除行时证据不会凭空消失） |

### 5.4 不要用 `v-record` 存「不该给模型看的」

`fields` 里放什么就发什么（只做长度与深度上的限制）。手机号、内部 id、成本价这类东西
**不要放进去** —— 它会被拼进每次请求的上下文里。

---

## 6. `useAgentState`：让模型「知道此刻状态」

动作是「能做什么」，记录是「有什么数据」，状态是「**现在是什么样**」。
三者合起来，模型才有完整的页面世界观。

```ts
// 在组件里调用（随组件卸载自动注销）。下面这段是 cases/010 的用法**照着 Todo 的状态改写的**。
const { query, filter, counts, visible } = todos;
const off = useAgentState("todo_view", () => ({
  filter: filter.value,
  query: query.value,
  筛选后可见: visible.value.length,
  共: counts.value.total,
  未完成: counts.value.active,
}), { description: "Todo 列表：当前筛选与可见条数" });
// 组件级会自动注销；应用级按路由切换时可手动 off()
```

会被拼进上下文（以及 `<page_data>`）：

```json
<page_data>{"todo_view":{"filter":"completed","query":"","筛选后可见":2,"共":6,"未完成":4}}</page_data>
```

**设计取向：只暴露「视图」，不倾倒 store。** 不要把整个 Pinia / Vuex 交出来：
token 花在没人看的字段上，还可能带出敏感数据。挑对 agent 有意义的那几个值，一句说明。

### 6.1 Pinia / Vuex：显式挑字段

store 场景不用再手写闭包。`useAgentStoreState()` 用字段白名单，Pinia 的 state / getter、
Vuex 的 state / getters 走同一个入口：

```ts
import { useAgentStoreState } from "@plingjs/vue";

// Pinia
const todos = useTodoStore();
useAgentStoreState("todo", todos, ["query", "filter", "counts", "allDone", "isFiltered"], {
  description: "Todo：当前搜索词、筛选与计数",
});

// Vuex 写法不变；同名时 state 优先
useAgentStoreState("todo", store, ["query", "filter", "counts"], "Todo 当前的筛选与计数");
```

需要改名 / 换算 / 嵌套取值时，第三参改成 selector：

```ts
useAgentStoreState("orders", orderStore, (s) => ({
  status: s.status,
  order: s.ascending ? "金额升序" : "金额降序",
  shown: s.shown,
  total: s.total,
}));
```

字段拼错或 getter 不存在会在**接入期**报错；不会让模型长期看到一组空值。
它仍然只读、仍然每轮重算，写回必须声明成动作。完整例子：`cases/039-vue-store-state`。

> 真实的两个故障都是它缺位造成的：模型看不到搜索框里已有内容 → 一路往「更小」找 →
> 列表被筛成 0 行 → 动作根本没注册 → `ACTION_NOT_FOUND`。有了状态，它会先清筛选再操作。

---

## 7. 入口：`<AgentDock>` / `<AgentChat>` / `<AgentPanel>`

### 7.1 `<AgentDock>`：一个标签接完（99% 的项目用这个）

```vue
<AgentDock
  title="Todo 助手"
  :quick="['把优先级最高的一件事标记完成', '把已完成的待办都清掉']"
  :config="{ minActionIntervalMs: 600 }"
  :gate="() => gateEnabled"
  @event="onEvent"
/>
```

| prop | 作用 |
| --- | --- |
| `title` / `placeholder` / `greeting` | 文案；`greeting` 是空会话欢迎语，旧属性 `emptyHint` 仍兼容但已弃用 |
| `quick` | 推荐操作；支持短标题、完整提示词和说明，空会话最多展示 3 项，完整列表可从页面操作菜单打开 |
| `showActivity` | 是否显示「运行」页签；设为 `false` 只隐藏入口，不停用事件与审计回调 |
| `defaultOpen` | 初始是否展开 |
| `config` | 覆盖模型配置（只写想改的字段） |
| `llm` | 注入模型实现（测试的脚本模型 / 走自己薄 Node 层的实现） |
| `gate` | 确认通道开关：返回 false 则**所有**动作直接执行 |
| `registry` | 一般不用传，默认用 `app.use` 装的那个 |
| `layout` | `"dock"`（默认，右下浮窗）或 `"sidebar"`（贴视口边缘） |
| `side` | sidebar 贴哪一边：`"right"`（默认）/ `"left"` |
| `launcherPlacement` | sidebar 收起后的入口位置：`"bottom"`（默认，水平右下 / 左下）或 `"center"`（旧的竖排边缘标签） |
| `launcherLabel` | 自定义收起状态入口文案；默认使用当前语言的 `Ask Pling` / `问助手` |
| `debug` | 在「运行」里显示只读诊断检查器；默认 `false`，可传 `{ maxCalls }` |
| `modelSettings` | 模型连接入口：`off`（默认）/ `readonly` / `{ mode: "byok", persist?: "memory" \| "session" }` |

事件：`@event`（每条会话事件：`user` / `assistant` / `tool_call` / `tool_result` / `blocked` / `handoff` / `notice` / `final` / `cancelled` / `error`）、
`@open`（展开收起）。组件还 `defineExpose({ runtime, send })`，业务要主动发一句话时用得上。

**浮窗里有三个页签，分工要先说清**：

| 页签 | 给谁看 | 放什么 |
| --- | --- | --- |
| 对话（默认） | 用户 | 人话；执行期间只有一个「正在执行…」的指示，**不出现** `composer_text{"text":…}` / `ok` 这种动作流水 |
| 运行 | 排查 / 验收 | **一步一条**：动作 id、开发者写的 `desc`、模型填的**参数**、结果（成功 / 失败 / 已拦截）、保真度与告警 |
| 个人设置 | 用户 | 浏览器本机记忆与自定义 Skill；用户可以查看、编辑、启停和删除 |

为什么这么分：流水对用户是噪音（他要知道的是「在动 / 做完了 / 失败了」），
但对排查是**唯一可信的来源**（「它到底填了什么、为什么没生效」）。
所以流水不删，只是换了地方 —— 两个页签看的是同一份事件流。

「运行」是一个连续容器，不再拆成互相替换的子页面。模型连接由顶部的模型名徽标展开，诊断信息由执行记录标题旁的文字入口展开；打开设置或诊断只改变各区域的展开状态，执行记录始终留在原处。

「个人设置」里的**记忆默认关闭**。开启后，用户可以手动维护长期偏好；默认开启的「自动保存明确提出的记忆请求」只处理“记住……”这类明确指令，普通聊天不会被推断、归档或保存。输入修改会自动保存，清空立即生效并提供短暂撤销。自定义 Skill 是用户编写的纯文本指导：新建项默认按当前请求和安全页面标签匹配，每轮最多选 3 条，也可设置为始终使用。旧版保存的 Skill 为兼容起见仍按全局规则生效。启用的记忆与匹配到的 Skill 会在每轮模型请求前加入上下文，但不会改变页面动作、权限和确认闸门。首次使用前会探测 `localStorage` 读写能力；不支持时设置页会说明并停用编辑。内容只在当前浏览器、当前站点，不会跨设备同步；页面脚本和浏览器扩展可能读取它，不应存密码、API key 或敏感信息。

多账号共用同一站点时，用账户标识隔离存储键：

```ts
createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});
```

默认键为 `pling:assistant-preferences:v1`。记忆上限 2000 字符；最多 8 个 Skill，每个名称上限 80 字符、说明上限 2000 字符。Skill 匹配只读取用户当前请求、页面标题与路径、活动区域、动作说明和任务标题，不读取整份 store 或业务记录。编辑保存不会重置当前会话。

面板高度是**写死的**（`height: min(600px, calc(100vh - 120px))`）：两个页签共用同一块地方，
切页签时不会缩一下（那看着像页面高度突然变了）。浮窗整体 `position: fixed` 也是这个原因，
面板类 UI 不能参与文档高度（否则滚动会形成自咬回路，见 §11）。

诊断读数放在**运行**页签顶部，不占对话空间：`本轮 3 / 10 轮` 是**这一条指令**的预算
（`VITE_AGENT_MAX_TURNS`，一次 `send()` 内最多几次模型往返），`累计 N 次调用` 是**整段会话**的累计
（重试、压缩也算进去）。两者必须分开报；混着说会出现「20 次调用 / 最多 10 轮」这种自相矛盾的读数。
点「清空」= 开一段新会话：轮数与累计读数一起归零（`telemetry.clear()`）。关闭确认时，对话底部仍会保留
`确认已关` 的安全提示 —— 这不是调试信息，不能收进页签。

业务自己的审计日志仍然归业务（`@event`，见 §9.2）——「运行」是**框架自己**那份。

**配置的优先级**（越靠近页面越具体）：`默认值 ← .env.local ← createPling({ agent: { config } }) ← <AgentDock :config>`。

`modelSettings` 是**显式 opt-in**，默认不改变任何界面：

- `off`：不显示模型设置，生产应用应保持这个默认值。
- `readonly`：只展示应用托管的地址和模型，密钥留在服务端。
- `byok`：**Bring Your Own Key**。允许在「运行」里填写 OpenAI 兼容地址、模型和 API key；密钥默认只在内存，`persist: "session"` 才进入 `sessionStorage`，永不写 `localStorage`。

`modelSettings` 目前只有 `mode` 和 `persist` 两个参数，没有其他隐藏项：

```ts
"off" | "readonly" | { mode: "byok"; persist?: "memory" | "session" }
```

`persist` 只有 `memory`（默认，当前运行时）与 `session`（当前标签页的 `sessionStorage`，关闭标签页清除）两种；`readonly` 没有用户密钥，`persist` 会被归为 `memory`。

保存新连接会取消旧会话、清空对话与诊断记录，并用新配置重建运行时；不会在飞行请求中替换模型。应用已经注入 `llm` 时，`byok` 入口自动隐藏。公开演示和生产 SaaS 不应使用 `byok`，见 `docs/MODEL-ACCESS-01.md`。

要查看页面快照、暴露状态、真实请求 messages、tools 与响应，必须显式开启诊断检查器（`<AgentDock debug>` 或 `createPling({ agent: { trace: true } })`）。调用记录只会在真正发送过一次模型请求后出现；状态区只显示 `useAgentState` / `useAgentStoreState` 暴露的只读视图。

诊断默认保留最近 20 次模型调用，可用 `:debug="{ maxCalls: 8 }"` 调整。所有调用都保留一行摘要；只有当前展开的那一条会挂载完整 messages、tools、response 和请求时页面快照。这样既能看见失败链路，又不会把每轮累积的完整上下文同时塞进 DOM。聊天历史不能替代这份记录：它没有 system prompt、页面投影、tools schema、工具原始回执和请求快照。

完整案例：`cases/076-vue-model-settings`；只读诊断检查器：`cases/075-vue-debug-inspector`。

### 7.1.1 内联会话与「智能动作」入口

企业工作台经常希望 agent 有一个稳定位置，同时业务按钮旁边多出一些
「智能汇总 / 解释风险 / 按这行追问」的入口。需要真正占一列时用 `<AgentInline>`：

```vue
<!-- 1. 共享会话：参与布局，没有 fixed / z-index / launcher -->
<AgentInline title="Order copilot" />

<!-- 2. 人使用的任务入口：不是 v-tool，不会进模型工具清单 -->
<button v-task="'Summarize the pending orders'">Summarize</button>
```

程序化入口同理：

```ts
const pling = usePling();
await pling.ask(`Explain the risk in order ${order.id}`);
```

三个边界必须记住：

1. **`v-tool` 与 `v-task` 方向相反**：前者是「agent 可以操作这个元素」，后者是「人可以在这里给 agent 派任务」。
   任务按钮如果声明成 `v-tool`，模型会看到一个“点击后给自己发 prompt”的工具，属于工具污染，也可能递归。
2. **多个入口、一个会话**：`v-task` / `pling.ask()` 只负责把 prompt 送到共享 surface，不创建第二段历史。
   正常页面只挂载一个 `<AgentInline>` 或 `<AgentDock>`。
3. **没有会话时显式失败**：`pling.ask()` 会以 `PLING_TASK_SURFACE_MISSING` 拒绝，不静默丢任务。

`<AgentDock>` 现在是薄外壳：定位、启动按钮和 z-index 在外面，真正的会话主体是 `<AgentInline>`。
因此默认用法 `<AgentDock />` 不变，企业工作台可以直接放 `<AgentInline />`。

页面排满、又不方便改网格时，可以让同一个 `<AgentDock>` 变成视口侧边栏：

```vue
<AgentDock layout="sidebar" side="right" title="Order copilot" />
```

展开时占满可用高度；收起后默认留下右下 / 左下水平入口，历史不丢。需要旧的视口中线竖排标签时传
`launcherPlacement="center"`，入口文案用 `launcherLabel` 或 `ui.messages` 定制。它是覆盖层，不自动挤压页面：
需要真实占一列时用 `<AgentInline>`，不要用 body padding 模拟 push。窄屏（≤720px）会自动退化为浮层。
宽度用 `--pling-sidebar-width` 覆盖。

`v-task` 的值可以是字符串，或 `{ prompt, surface?, disabled? }`。当前会话正在执行时，新的任务入口默认被忽略，
不会并发启动第二个循环。完整案例见 `cases/072-vue-inline-smart-actions` 与
`cases/073-vue-agent-sidebar`。

### 7.2 想完全自己控制 UI → `<AgentChat>` + `createAgentRuntime()`

```ts
import { createAgentRuntime, resolveAgentConfig } from "@plingjs/agent";

const runtime = createAgentRuntime({
  registry: pling.registry,                                  // 不给 = 纯聊天（不绑页面）
  config: resolveAgentConfig({ env: import.meta.env }),         // 想显式覆盖就再传 config
  llm: myLlm,                                                  // 可选：换成你自己的实现
  onEvent: (event) => (events.value = [...events.value, event]),
  onApproval: (pending) => (pendingApproval.value = pending),
  onHandoff: (pending) => (pendingHandoff.value = pending),   // 人工接力（S5）
});
await runtime.session.send("把优先级最高的一件事标记完成");
```

> `<AgentDock>` 已经把上面这些接好了（它是 `<AgentChat>` + `createAgentRuntime` 的一层薄壳）。
> 只有「循环不在浏览器」「要接自己的审批流」「要自己渲染人工接力」「要在别处主动发一句话」时才自己接。
> 自己渲染接力时，把 `pendingHandoff` 传给 `<AgentChat>`，把它的 `@handoff="(done) => runtime.handoffs.reply(done)"` 接上。

`<AgentChat>` 是**纯展示**组件（`events` / `pending` / `running` 进来，`@send` / `@reply` / `@stop` 出来），
所以它同时适配两种拓扑：循环在浏览器（`LocalSession`）、或者循环在服务端（事件推过来）。

它有一个 `tools` 开关，**默认 `false`**：对话里不画动作流水（`call` / `result` 两行），
只留人话 + 一个「正在执行…」的指示；打开它才把流水也画出来（调试器 / 终端 / 想全看的自定义面板用）。
动作细节另外有一条路：`toActivityRows(events)`（见 §9.2），自己画 UI 时用它。
助手说明与最终回复默认按 Markdown 渲染；用户输入、错误和提示保持纯文本。原始 HTML 不解析；该行为在 `<AgentDock>` 与 `<AgentChat>` 一致。

### 7.3 `<AgentPanel>`：调试面板（上线删掉）

把快照渲染成人能看的东西：动作清单 + 参数输入 + 执行结果 + 行数据 + 状态。
业务侧自己的读数（审计日志之类）用第 7.1 节的 `@event` 或插槽接，**不要 fork 框架组件**。

调试面板也会显示**交互声明覆盖率**：扫描当前挂载范围里的按钮、链接、表单控件与常见 ARIA 控件，区分直接声明、L1 派生、容器级关联和未声明元素。点「重新扫描」可读取当前 DOM。容器级关联只按 DOM 祖先关系判断，会计入百分比但需要人工核对。

Vite dev 首次挂载后还会自动扫一次：若有未声明控件，会通过 `onWarn`（默认 `console.warn`）给出覆盖率、未声明数量和下一步；测试 / 生产构建默认不输出。它只提示，不会偷偷补动作。需要显式开关时用 `createPling({ diagnostics: true | false })`。

代码里可直接读取同一份只读报告：

```ts
const report = pling.inspectCoverage(); // app.mount() 后调用
console.table(report.targets); // grouped + missing
```

该扫描用于迁移检查，不会注册动作或改变 Agent 能力；扫描范围和限制见案例 `cases/032-vue-coverage/docs/TUTORIAL.md`。

### 7.4 界面语言与主题：`@plingjs/ui`

框架自己的控件（悬浮按钮、页签、空状态、确认框、ARIA label）默认说英文，业务页面不用改。
Vue、React、Vanilla 共用同一个 `createPling({ ui })` 形状：

```ts
// 默认：en-US；不配置 ui 时不会出现硬编码中文
const pling = createPling();

// 中文项目：在入口显式选一次
const pling = createPling({ ui: { locale: "zh-CN" } });
```

运行时切换不需要刷新或重新挂载：

```ts
pling.ui.setLocale("zh-CN");
pling.ui.locale;          // "zh-CN"
pling.ui.setTheme("dark");
pling.ui.resolvedTheme;   // "dark"
```

React 与原生 JS 只是入口不同，`ui` 配置和控制器的语义完全相同：

```tsx
// React
const pling = createPling({ ui: { locale: "zh-CN" } });
<PlingProvider pling={pling}><AgentDock /></PlingProvider>
```

```ts
// Vanilla
const pling = createPling({ ui: { locale: "zh-CN" } });
pling.dock();
```

完整的 `ui` 配置：

```ts
const pling = createPling({
  ui: {
    locale: "en-US",       // "auto" 才读浏览器语言；不支持的语言回退英文
    theme: {
      mode: "light",       // light / dark / auto（跟随系统）
      tokens: { colorPrimary: "#2e9df7", radiusLg: "16px" },
    },
    messages: { "en-US": { "dock.launcher.open": "Ask the page" } },
    classNames: { launcher: "brand-launcher" },
  },
});
```

几条边界一定要知道：

- **只翻译框架文案**。`<h1>Today</h1>` 切到中文后仍然是 `Today`；业务页面的 i18n 继续用应用自己的方案。
- **`ui.locale` 不翻译模型脚手架，但会约束回答语言**。系统提示、页面上下文标题、动作标签与工具 schema 固定英文；业务声明的 `desc` / 区域名 / 行字段保持原文。中文界面会在系统提示末尾追加「面向用户的解释和最终回答使用中文；用户最近一条消息使用其他语言或明确要求其他语言时除外」；`setLocale("zh-CN")` 后下一条消息即生效，不需要重建会话。不要为不同界面语言复制多套 demo。
- **「运行」的框架摘要也跟随语言**。变更证据、复合动作、拦截原因、保真度标签都会按 `ui.locale` 生成（英文模式是 `Changed: ...`，不会混入中文）；开发者写的 `desc` 与业务参数保持原文。
- **错误码不翻译，展示摘要跟随语言，模型侧消息固定英文**。`ACTION_NOT_FOUND` / `PERMISSION_DENIED` / `LLM_FAILED` 等 code 原样保留；展示层通过 `@plingjs/ui` 的稳定映射生成当前语言摘要，「运行」再按 locale 翻译框架告警。发给模型的错误 `message` 与工具回执固定英文，业务自己抛出的错误原文保持不动。配置缺失使用 `runtime.readiness.code + params` 生成诊断，不把中文 `hint` 混进英文界面。
- **主题只作用于 Pling subtree**。不修改 `body`、全局背景或业务 CSS；token 以 `--pling-*` 变量输出，`classNames` 是补充挂钩，不是第二套主题系统。
- **`setTheme()` 是替换**。先设置过品牌 token，再 `setTheme("dark")` 会回到内置深色 token；要保留品牌色就写 `setTheme({ mode: "dark", tokens: brandTokens })`。

语言匹配规则：显式 locale 精确匹配 → 同语言匹配（`zh` → `zh-CN`）→ 回退 `en-US`。
只有显式写 `"auto"` 才会读取 `navigator.languages`。自定义语言通过 `messages` 增加目录即可；
缺 key 时先回退英文，最后才显示 key。

完整用法见 `website/operations/theme-locale-and-accessibility.md`，参数表见 `website/reference/ui-messages-theme-locale.md`，
可运行案例是 `cases/071-vue-english-ui`（Vue 视觉演示）与
`cases/074-cross-adapter-ui-theme`（Vue / React / Vanilla 的同一份消息、token 与 class 契约）。

---

## 8. 安全与确认：`kind` / `confirm`

### 8.1 两个概念

- `kind`：**风险等级**（`read` / `write` / `danger`），声明期静态标注，可审计；
- `confirm`：**要不要问人**（`true` / `false` / `'always'`），省略就按 `kind` 推；
- `handoff`：**这一步要人亲手做**（验证码 / 本人复核）。它和确认不是一回事：
  确认是「人来批」，接力是「人来做」；写了 `handoff` 就不会再叠加确认（见 §3.14）。

解析规则（`resolveApproval`）：

| `kind` | `confirm` | 结果 | 面板表现 |
| --- | --- | --- | --- |
| 任意 | `false` | 不问 | 直接执行（danger 标 `false` 会告警） |
| 任意 | `'always'` | 每次都问 | 只给「批准本次」 |
| `danger` | 省略 / `true` | 每次都问 | 只给「批准本次」（**danger 永远不能「总是允许」**） |
| `read` / `write` | `true` | 问一次 | 给「批准本次 / 始终允许这类动作」 |
| `read` | 省略 | 不问 | —— |
| `write` | 省略 | 看应用配置 | `defaultApproval` = `danger`（默认）→ 不问；= `kind` → 要问 |

`defaultApproval` 是**声明期**设定（`.env.local` 的 `VITE_AGENT_DEFAULT_APPROVAL` 或 `config`），
影响的是快照里每个动作的 `approval`，不是运行时开关。

### 8.2 默认策略与「宁可多问一次」

框架默认 `defaultApproval: 'danger'`：**只有 danger 问**，日常不打断用户。
代价是：漏标一个破坏性动作（本该 `kind: 'danger'`）就会静默执行。
如果你的页面写操作风险偏高，把它改成 `kind`（保守：read 不问 / write 要问 / danger 每次都问）。

单个动作想确认**不要**改全局 —— 直接在 `v-tool` 里写 `confirm: true`（Todo 案例的「全部完成」就是这么做的：
它是 write，但一次改整张列表，值得问一句）。

### 8.3 fail-closed

- 没写 `kind` → 当作 `write`；
- 原语有**风险下限**，声明不能更松（`click` 不可能低于 `write`）；
- 确认通道**打不开或超时** → 一律**拒绝**（不会「因为没人批就放行」）；
- 「未注册不兜底」在安全上的含义：模型点不到没声明的元素。

### 8.4 零后端的分层与什么时候需要 044

大多数项目到这里就够了：三档本地确认，不需要新服务、token 或数据库。

| 档位 | 声明 | 结果 | 典型动作 |
| --- | --- | --- | --- |
| 直接执行 | `confirm: false` | `none` | 搜索、筛选、勾选、可逆编辑 |
| 首次确认 | `confirm: true` + 普通 write | `ask` | 批量修改、保存编辑 |
| 每次确认 | `kind: 'danger'` | `ask-always` | 删除、清空、重置 |

044 的 challenge / receipt 是**可选的高保证档**：只有外部 Agent、不可逆高价值操作，或企业要求
服务端可验证批准记录时才需要。它不是 045 的默认依赖，也不应该成为普通 Vue 项目接入 pi 的前置条件。
完整取舍见 `docs/TRUST-01.md` 与案例 `cases/045-vue-trust-tiers`。

---

## 9. 节奏、观测、限额

相对日期需要一份实时的时区上下文。每次模型请求都会收到当前时刻、用户本地时间和业务本地时间；默认使用运行环境的时钟与时区，在浏览器中通常就是访问者设备的时区。服务端应从可信用户资料传入用户时区，业务日期则使用门店或账户配置的时区：

```ts
createPling({
  agent: {
    clock: {
      viewerTimeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
      businessTimeZone: "Asia/Shanghai",
    },
  },
});
```

`now`、`viewerTimeZone` 和 `businessTimeZone` 可传函数，Pling 会在每次模型请求前重新读取。无效时钟或时区会阻止模型请求，避免悄悄按错误日期继续。时间只帮助模型理解“下周二”等说法；写入时仍由业务服务用可信时钟和时区计算并校验。完整字段见 API 参考中的 `AgentClock`。

### 9.1 让动作看起来像人做的：`minActionIntervalMs`

**同一批**动作（一次模型响应里的多个调用，例如「填内容 → 点提交」）之间的最小间隔（毫秒）。
跨轮之间本来就有网络往返，不用管；同一批只隔一帧的话，弹窗会「唰」地开完又关，人看不清发生了什么。
建议 300–800。

### 9.2 观测：事件流 + 遥测

```ts
function onEvent(event: SessionEvent): void {
  if (event.type !== "tool_result") return;
  recordActivity(event.id, !("error" in event.result), detailOf(event.result));   // 业务自己的审计
}
```

- **业务视角**：`@event` → 你自己的日志 / 上报 / 落库；
- **框架视角**：浮窗的「运行」页签（内置，不用接）；
- **成本 / 稳定性视角**：`runtime.telemetry.summary()`（调用次数、重试、预算耗尽、token 用量；
  浮窗的「运行」顶部就显示着）。

两个纯函数把事件流翻译成给人看的东西（框架自己就用这两个，你自定义 UI 时直接复用）：

```ts
import { toActivityRows, toTranscriptLines } from "@plingjs/agent";

toActivityRows(events);                            // 一步步的账本：id / 参数 / 开发者写的说明 / 状态 / 详情
toTranscriptLines(events, { tools: false });       // 对话行：只有人话（不带动作流水）
```

别在组件里自己配对 `tool_call` / `tool_result`（顺序、确认、重试都会让它岔开，`toActivityRows` 已经处理了）。

失败调用的事件里还会带 `status` / `retryable` / `retryExhausted` / `reason`：

```ts
const summary = runtime.telemetry.summary();
summary.retries;        // 实际发生了多少次重试
summary.retryExhausted; // 多少次调用在预算耗尽后失败
```

`reason` 是截断后的错误文本，不含 prompt 与回复正文。网关与浏览器两层都使用这组字段名；
网关返回 `retryExhausted: true` 时，浏览器会停止再重试一次。

### 9.2.1 横切规则：工具钩子（S16）

单个动作的规则写在 `kind` / `confirm` / `available` 里；**所有动作**都要遵守的规则写在钩子里：

```ts
import { HookRegistry } from "@plingjs/agent";

const hooks = new HookRegistry();

hooks.addPreToolUse(({ id }) => {
  if (id.startsWith("remove@order:") && new Date().getHours() >= 18) {
    return { blocked: true, reason: "18:00 之后不允许删除订单" };
  }
});

hooks.addPostToolUse(({ result }) => {
  // 返回一份新 ExecResult 就替换；undefined = 不改
  return result;
});

createPling({ agent: { hooks } });
```

- `createPling({ agent: { hooks } })` 是应用级，所有 `<AgentDock>` / `runtime.session` 共用；
- 只想给一个入口：`<AgentDock :hooks="hooks" />`；
- 被拦截时模型收到 `HOOK_BLOCKED`，「运行」里也有原因；
- 钩子是应用侧扩展点，**不是安全边界**：真正的权限与限额仍要在服务端 / 薄 Node 层复做。

> 判据：规则属于「某一个动作」→ 写在声明里；规则属于「所有动作」→ 用钩子。
> 参考：`website/reference/agent-runtime-sessions-context-limits.md`。

### 9.3 限额与重试预算

```bash
VITE_AGENT_MAX_TOKENS=1024            # 单次响应的输出上限（发给模型的 max_tokens）
VITE_AGENT_MAX_TURNS=10               # 一次 send 内最多几次模型往返（「最多走几步」）
VITE_AGENT_CONTEXT_TOKENS=8192        # 整个对话的上下文预算
VITE_AGENT_RESERVE_FOR_OUTPUT=1024    # 给输出预留，先从预算里扣掉
VITE_AGENT_COMPACT_RATIO=0.8          # 到「可用预算 × 比例」就压缩历史
VITE_AGENT_KEEP_RECENT=6              # 压缩时保留最近几条原文
VITE_AGENT_MAX_RETRIES=3              # 浏览器侧最多重试几次，不含首次请求（0–5）
VITE_AGENT_RETRY_BASE_DELAY_MS=500    # 指数退避基数
VITE_AGENT_RETRY_MAX_DELAY_MS=4000    # 单次退避上限
```

别把 `MAX_TOKENS`（单次输出）和 `CONTEXT_TOKENS`（会话窗口）搞混 —— 这是最常见的一个坑。
这些值填得离谱（`compactRatio: 5`、预留比预算还大）时，面板会**直说哪一项不对**，而不是跑起来行为诡异。
重试次数限制在 0–5，延迟不能为负，且 `MAX_DELAY` 不能小于 `BASE_DELAY`。

### 9.4 配置全表（`.env.local`）

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `VITE_AGENT_BASE_URL` / `_MODEL` / `_API_KEY` | 空 | 连哪儿、用哪个模型、密钥（相对路径 `/llm/v1` 走 dev server 代理） |
| `VITE_AGENT_TEMPERATURE` | 0.3 | 采样温度 |
| `VITE_AGENT_MAX_TOKENS` | 1024 | 单次输出上限 |
| `VITE_AGENT_STREAM` | true | 流式（网关不支持 SSE 就关掉） |
| `VITE_AGENT_SYSTEM_PROMPT` | 空 | 应用自己的角色说明，**追加**在框架规则之后 |
| `VITE_AGENT_DEFAULT_APPROVAL` | `danger` | `danger`（只问 danger）/ `kind`（write 也问） |
| `VITE_AGENT_MIN_ACTION_INTERVAL_MS` | 0 | 同一批动作之间的最小间隔 |
| `VITE_AGENT_MAX_TURNS` 等五项 | 见 9.3 | 会话限额 |
| `VITE_AGENT_MAX_RETRIES` | 3 | 浏览器侧重试次数（0–5；0 = 关闭） |
| `VITE_AGENT_RETRY_BASE_DELAY_MS` | 500 | 指数退避基数（毫秒） |
| `VITE_AGENT_RETRY_MAX_DELAY_MS` | 4000 | 单次退避上限（毫秒） |

`VITE_AGENT_SYSTEM_PROMPT` 写「你是谁、什么口吻」；**不要**在这里重复操作规则
（框架已经写了「只能用清单里的 id / 先探索再动手 / 用用户的语言」等 8 条），
更不要试图替换掉它们 —— 少了框架规则，模型就会开始编动作 id。
回答语言也不写在这里：框架默认跟随用户最近一条消息，中文界面再附加中文回答约束；
应用提示词只描述身份、业务边界和领域约束。

---

## 10. 上线路径：测试期直连 → 生产走薄 Node 层

| 阶段 | 怎么连模型 | 为什么 |
| --- | --- | --- |
| 开发 / 测试 | 浏览器直连第三方（`.env.local`，CORS 不通就 `VITE_AGENT_PROXY_TARGET` 代理） | 最快，改一个环境变量就切换 |
| 生产 | 前端把请求发到**你们自己的薄 Node 层**，由它带上 cookie / JWT 去后端鉴权后再调模型 | 密钥不进浏览器、能审计、能限流、能换模型 |

代码上的差别只有一处 —— 注入 `llm`：

```ts
import { createPling } from "@plingjs/vue";
import { createOpenAiLlm } from "@plingjs/agent";

const pling = createPling({
  agent: {
    // 结构完全一样，只是 baseUrl 指向你自己的层；密钥留在服务端
    llm: createOpenAiLlm({ baseUrl: "/api/llm/v1", model: "internal", apiKey: "" }),
  },
});
```

业务组件**一行都不用改**（还是那个 `<AgentDock />`）。

### 10.1 薄 Node 层：`@plingjs/server`（S11）

`@plingjs/server` 把「自己写一层代理」变成一次创建：

```ts
import { createPlingGateway, toNodeHandler } from "@plingjs/server";
import { createServer } from "node:http";

const gateway = createPlingGateway({
  upstream: {
    baseUrl: process.env.PLING_UPSTREAM_BASE_URL!,
    apiKey: process.env.PLING_UPSTREAM_API_KEY!,
  },
  model: "chat-model",
  authorize: async ({ headers }) => {
    const user = await verifySession(headers.get("cookie"));
    return user ? { ok: true, user } : false;
  },
  retry: { maxRetries: 2, baseDelayMs: 500, maxDelayMs: 4_000 },
  onAudit: (event) => auditLog.write(event),
});

createServer(toNodeHandler(gateway)).listen(5192);
```

浏览器配置只有路径与模型名：

```ts
createPling({
  agent: { config: { baseUrl: "/api/llm/v1", model: "chat-model", apiKey: "" } },
});
```

它保证：密钥只在服务端、鉴权缺失时 fail-closed（503）、上游地址固定（防 SSRF）、
请求体 / 超时 / 模型白名单有限额、瞬时故障有界重试、审计只记元数据、SSE 原样透传。
重试只覆盖 408 / 425 / 429 / 5xx、网络失败和响应头超时；400 / 401 等确定性错误不重试。
流式请求一旦开始透传就不再重放。错误响应与审计都会带 `retryable` / `attempts` 语义；
重试预算用完时返回 `retryExhausted: true`，浏览器侧 `createLlmChain` 会停止再放大一轮。
它**不搬 agent 循环**，也不理解页面动作。

案例：`cases/031-vue-node-gateway`；教程：`website/operations/connect-a-model-gateway.md`。

### 10.2 页面 agent 评测：`runEvaluation()`（M3）

评测一条任务时，**过程与结果要一起看**。只检查模型调用了哪些动作，会漏掉「调用了但业务没变」；
只检查最终回答，会漏掉「一路报错碰巧答对」。

```ts
import { runEvaluation, formatReport } from "@plingjs/agent";

const report = await runEvaluation({
  run: (input) => loop.run(input),
  hooks: loop.hooks,
  events: () => session.events(),
  cases: [
    {
      name: "发货并返回列表",
      input: "打开 SO-1002 的详情，把状态改为已发货，然后返回订单列表。",
      expectTools: ["open@order:SO-1002", "set_status@shipped", "back_to_orders"],
      expectNotTools: ["set_status@pending"],
      maxToolErrors: 0,
      verify: () => findOrder("SO-1002")?.status === "shipped",
    },
  ],
  reset: async () => {
    loop.reset();
    resetOrders();
    await router.push("/orders");
  },
  measure: () => ({ turns: loop.turnsUsed }),
});

console.log(formatReport(report));
```

- `expectIncludes` / `expectTools` / `expectNotTools`：回答与动作过程；
- `maxToolErrors`：正常任务建议写 `0`，未知动作、拦截、执行失败都会计入；
- `verify`：直接读业务数据 / 路由，确认动作真的做成了事；
- `measure`：把轮数、调用数等读数带进结果；
- `reset`：每条用例开始前清理历史与业务状态，可以异步。

案例：`cases/033-vue-agent-eval`（同一套 cases 可换脚本模型或真模型）。

### 10.3 外部 Agent 接入：`@plingjs/surface`（实验）

页面里的 `<AgentDock>` 不是唯一客户端。`@plingjs/surface` 把**同一份 registry**投影成
外部 Agent 可发现、可调用的协议面：

```ts
import { createExecutor, createPolicy } from "@plingjs/core";
import { createSurface, SURFACE_PROTOCOL } from "@plingjs/surface";

const executor = createExecutor({
  registry: pling.registry,
  policy: createPolicy(null), // 没有确认通道时，需要确认的动作一律拒绝
});

const surface = createSurface({
  registry: pling.registry,
  execute: (id, args) => executor.execute(id, args),
  app: "todo",
  // 数组是精确 allowlist，也可写折叠模板 approve@order；函数写法适合更复杂的动态规则
  expose: (id) => ["toggle_all", "add_todo"].includes(id) || id.startsWith("approve@order:"),
  // 已验证会话：传输层 / 后端负责验证，这里是唯一身份真相；省略 = 仅本地调试的开放模式
  session: () => verifiedSession,
  // 可选生产闸门：按会话限流、invoke 防重放、只记元数据的审计
  rateLimit: { maxRequests: 60, windowMs: 60_000 },
  replay: true,
  onAudit: (event) => auditLog.write(event),
  onAuditError: (error, event) => auditAlert.report(error, event),
});
```

`verifiedSession` 必须显式给出 `agentId / sessionId / userId / expiresAt / scope`。最终能力是
`expose ∩ session.scope`；缺失、非法、过期或撤销都会 fail-closed。Cookie / JWT / 委托 token
不进入协议对象，也不进入响应或 Agent 上下文。

凭证生命周期本身不属于 Surface 内核。完整本地参考见
`cases/049-vue-delegation-credentials`：后端签发短期 opaque token 并只存哈希，
`introspect` 返回安全视图，页面再映射成 `SurfaceSession`；`refresh` 轮换 token 但保持
同一 `sessionId`，`revoke` / 过期 / 跨用户立即拒绝。凭证控制只给真人，不声明成 `v-tool`。
`cases/050-vue-delegation-revocation` 再用按用户隔离的 SSE 广播撤销 / 轮换；事件只含关联
id、原因与时间，页面收到自己的凭证事件后立即失效，断流时仍由每次调用前的 introspect 兜底。
`cases/051-vue-delegation-multi-instance` 进一步给出多实例参考：两个 Node 进程共享凭证文件、
签名会话与事件日志；A 签发、B 调用，A 撤销后 B 的 SSE 与下一次调用同时失败。
`cases/052-vue-delegation-package` 把稳定部分提炼成可选集成包 `@plingjs/delegation`：
`createDelegationHandler()` 提供 Web 标准 HTTP / SSE 语义，`createDelegationClient()` 与
`toSurfaceSession()` 供页面使用；企业只实现 `DelegationStore`、`DelegationEventBus` 与
`DelegationIdentity` 三个 port。数据库、Redis、SSO 与业务授权仍不进入核心框架。
自写生产适配器时，先跑 `@plingjs/delegation/testing` 的 store / event bus 一致性套件；它覆盖
scope 去重、轮换、跨用户绑定、撤销 / 过期、稳定错误码与事件字段白名单，但不能替代真实
SSO、并发事务、落盘哈希检查或跨副本消息投递测试。
生产蓝图的结论是：**Postgres 是事实来源，Redis 是加速器，SSE 是提示**。refresh / revoke 的凭证
变化和 outbox 行必须在同一事务里；`DelegationEventBus.publish()` 允许异步，handler 会等待它，
但通知失败不会把已经提交的撤销伪装成 500，下一次 introspect 仍会 fail-closed。完整 schema、
outbox、Redis 限流 / 重放与两副本验收见 `docs/PRODUCTION-01.md` 和
`website/operations/deploy-to-production.md`。
可运行的参考适配器在 `cases/053-node-delegation-production-ports`：Postgres store 与 outbox 同事务、
按实例游标消费事件、Redis 固定窗口限流与 `SET NX PX` 防重放；PGlite 默认验证真实 SQL，
真实 `pg` / `ioredis` 集成测试用环境变量开启。

`rateLimit` 对每个 `handle` 请求计数；`replay` 只保护 `invoke`。同会话重复使用一个
`request.id` 会返回 `REPLAY_DETECTED` 且不会再次执行；这是拒绝重放，不缓存旧响应。
网络自动重试要使用新的 `request.id`。`onAudit` 只提供身份、能力 / record、结果、错误码与耗时，
不包含参数或响应正文。审计写入失败会进入 `onAuditError(error, event)`，便于接日志 / 指标 / 告警；
它自身失败也不影响业务结果。`cases/054-node-surface-audit-log` 给出参数化写 Postgres 的参考，
串行队列 + `flush()` 用于优雅停机与测试。

高风险操作还要回答“哪一次真人审批允许了它”。`cases/055-node-approval-audit-link` 给执行器
增加 `SurfaceExecutionContext`（`requestId / capability / record / session`），宿主据此按完整绑定
找回已消费 challenge，并通过 `SurfaceExecutionResult.approval.id` 交回公开关联 id。Surface 把
`approvalId` 写进审计后，在协议响应返回前剥离，Agent 看不到审批 id。关联失败不改写业务结果；
审计仍以 `approval_id = null` 落库，同时进入 `onError`，高风险动作应据此告警 / 复核。

默认限流与防重放只在当前实例内生效。多副本部署可以给 `rateLimit.limiter` 注入
`SurfaceRateLimiter`（Redis 共享计数），给 `replay.guard` 注入 `SurfaceReplayGuard`
（原子占用 `session + request.id`）。适配器只收到已验证会话的稳定绑定；抛错时协议返回
`RATE_LIMIT_UNAVAILABLE` / `REPLAY_GUARD_UNAVAILABLE` 并在 executor 之前 fail-closed。
见 `website/reference/surface-protocol.md` 的“分布式闸门”。

外部 Agent 先 `describe`，再 `invoke`：

```ts
const description = surface.describe();
// → { protocol, capabilities, context }

const response = await surface.handle({
  protocol: SURFACE_PROTOCOL,
  id: "req-01",
  method: "invoke",
  capability: "add_todo",
  input: { text: "买牛奶" },
});
```

关键边界：

- **能力只声明一次**：外部 Agent 和页面 Agent 共用同一份 `v-tool` / `v-record` / 状态视图；
- **执行只有一条路**：`invoke` 必须走现有 executor，确认、人工接力、期望、变更证据不重写；
- **没有 DOM 逃逸口**：不提供 `click(selector)` / `eval`，未暴露的能力直接拒绝；
- **行内动作先折叠再暴露**：42 行审批只占一条 `approve@order(record)`，record 仍按当前可引用集合校验；
- **协议错误与业务失败分层**：包络错误是 `ok: false`；动作不存在 / 权限拒绝仍是 `ExecResult`；
- **身份由宿主验证**：WebSocket、MCP、postMessage 各自复用 `describe / invoke`，但必须先验登录态
  与委托凭证，再把 `SurfaceSession` 交给内核；凭证本身不进入协议。
- **生产闸门可选但显式**：限流、防重放、审计默认关闭；接第三方时应主动打开，并接受
  “同会话 request.id 不可复用”的协议约定。
- **传输不属于内核**：协议包不实现 WebSocket / stdio；限流 / 防重放 / 审计状态在单个 Surface
  实例内，多副本部署仍要网关的共享存储。完整安全模型见 `docs/SURFACE-01.md`。

> `createPolicy(null)` 只拒绝**声明为需要确认**的动作；它不会自动把所有写操作变成需要确认。
> 接外部 Agent 时先只暴露只读能力；开放写操作必须同时有 allowlist、确认通道与后端校验。

什么时候用：你要验证外部 Agent 能否直接复用企业页面能力，而不是靠猜 DOM。

案例 041（`cases/041-vue-order-surface`）先用两个标签页验证了这条契约；案例 042
（`cases/042-vue-order-mcp`）把它推进到进程外 Agent：

```text
Vue 页面 ──WebSocket(127.0.0.1)── 本地桥 ──stdio MCP── Codex / Claude
```

页面侧仍只接一次 `installOrderSurface({ registry, approval, transport })`；MCP 只暴露
`pling_surface_describe` / `pling_surface_invoke` / `pling_surface_approval_status` 三个工具。
写操作返回 `pending_approval`，Agent 没有“代批准”工具；用户必须回到业务页点“允许本次”，
之后 Agent 才能用 status 查到真实 `ExecResult`。案例自带
`pnpm --filter @plingjs/case-042-vue-order-mcp smoke`，不需要安装 Agent 就能验证完整 MCP 闭环。

案例 043 继续把页面本地确认升级成一次性审批回执：用户点“允许本次”后，页面带用户会话请求
本地审批后端的 `grant`，拿到一个 Agent 看不到的 opaque token，再立即 `consume`。回执绑定
`requestId / capability / record / argsHash / userId / agentId / sessionId / expiresAt`，
只能消费一次；后端只保存 token hash。只有 consume 成功，executor 才执行真实业务动作。

案例 044 再收紧一步：**challenge 由审批后端签发**。页面在展示确认面板前只提交一份草稿，
后端生成 `challengeId / challengeToken`、用当前用户会话覆盖 `userId`、限制 TTL，并把完整
绑定保存在服务端。页面只能拿到 `challengeId / expiresAt` 用于展示；用户点“允许本次”后，
`grant` 只接受 `challengeId + challengeToken`，`consume` 只接受 receipt token + challengeId。
页面无法在签发后换掉记录或参数，也不能伪造一个后端没签发过的 challenge。

```text
Agent invoke
  → pending_approval（无 token）
  → 页面 POST /approval/challenge（后端签发并保存绑定）
  → 用户回业务页确认
  → 页面用 challengeId + challengeToken grant
  → 页面 consume receipt
  → executor 执行 → approval_status 查 done
```

这仍然是参考门禁，不是生产授权的全部：草稿仍由页面提交，后端还不能独立证明它等于
真实业务动作；用户会话是本地模拟，consume 与真实业务写操作尚未放进同一事务。完整边界见
`cases/044-vue-order-approval-issued/docs/TUTORIAL.md`。

---

## 11. 原理：说一句话之后发生了什么

```
①你写的声明                 ②快照（此刻）              ③拼进模型请求
v-tool / v-record    ──▶   registry.snapshot()   ──▶  system + <page_data> + 工具表
v-scope / useAgentState      （裁剪 + 有界序列化）        （动作 → tool schema，id ↔ name 映射）
                             ▲ 取之前先 settle：等 DOM 落地 + 等页面停下来（滚动 / 动画，§3.9）
                                                                  │
            ⑦观察：刷新世界，进入下一轮                             ▼
     ┌───────────────────────────────────────────────   ④模型决定调用哪个 tool
     │                                                             │
     │  ⑤执行流水线（7 步，永不抛异常，返回结构化结果）              ▼
     │  1 查绑定 → 2 解析参数 → 3 权限决策（fail-closed）      tool_call
     │  → 4 参数校验 → 5 元素可用性（带原因）→ 6 执行原语
     │  → 7 观察（等路由 / 等渲染 / 等动画）
     │  （第 6 步有两条岔路：`run` 是「做这一下」；`steps` 是「按顺序做这一串」，
     │    逐步解析 + 每步之后落定 + 一份证据 —— §3.10）
     │                                                             │
     └──────────────────────  tool_result（结果 / 结构化错误）◀──── ⑥
```

四个关键设计（读懂它们，就知道怎么用）：

1. **快照 = 此刻**。模型看到的动作清单**不是**你写的全部声明，而是「此刻可用 + 在活跃作用域内 + 落在可见区」的那部分；
   行内动作是刻意的例外：活跃区域内、但滚出视口的行仍会以 `offscreenRecordActions` + `recordIds` 形式保留身份，
   执行前由框架自动滚动（3.17）。
   
   推论：动作会因为页面状态变化而**消失**（「清除已完成」清完之后就不可用了）。所以系统提示里有一条：
   刚做成功的动作消失 ≠ 没生效，**以工具返回结果为准**。
2. **读与写对称**。动作清单说「能点什么」，行数据（`v-record`）说「这些是什么」，状态（`useAgentState`）说「现在怎样」。
   缺一个，模型就会用猜的补上。这两边共享**同一个 id 空间**：行内动作会按 `v-record` 的行 id
   折叠成一条带 `record` 的模板（3.6），模型填的行 id 就是它读到的那个。
3. **失败要带原因，成功要带回执 + 变更证据**。执行失败返回结构化错误（`ACTION_NOT_FOUND` / `ACTION_UNAVAILABLE` /
   `PERMISSION_DENIED` / `INVALID_PARAMS`…），可用性失败还会带上**原因**；执行成功则带上
   `action: { id, description }`（「刚执行的是哪个动作、它是干什么的」）和 `changed`
   （执行前后快照的差异：新增 / 删除 / 改了哪几行、顺序、动作与状态 —— 见 §13.1 那一行）。
   `changed` 里 `observed: false` 时还会带一句告警：`No change was observed between snapshots`，
   并注明这一页只暴露了多少记录 / 动作。**「我调用了这个动作」和「页面真的变了」是两件事**，
   前者以前就是全部回执，后者是企业场景最容易出问题的地方（点了不可用的按钮、改的是没暴露的数据）。
   为什么成功也要带：一个删除动作做完，被删的那一行**从快照里消失了**（记录没了、动作也没了），
   模型只看到 `{ok:true}` 的话，下一轮回头一看「列表里没有这条待办」，就会认真地说「没找到目标，所以没删」
   （浏览器实测原话）。模型只有「清单 + 结果」两个世界观，**原因和回执就是它的下一步和它的记忆**。
4. **保真度是诚实**。`high`（开发者背书 / 原生元素）/ `auto`（框架自动定位到内层原生元素）/ `low`（只能 DOM 模拟）。
   `low` 的动作执行后会带一句「仅 DOM 模拟，效果未验证」，并且快照里就标着 `fidelity:low` ——
   模型会谨慎对待，人类也知道哪里该补 `run`。
5. **聊天格式化只影响展示**。助手说明与最终回复通过 Markdown 渲染，用户输入与错误仍是纯文本；原始 HTML 关闭，避免把模型文本当作可执行页面代码。Markdown 不会改写会话事件或模型上下文。
6. **个人偏好不是页面能力**。用户记忆与 Skill 在每次请求前动态追加到系统上下文；它们不能创建动作、绕过确认或覆盖框架规则。用户只需编辑想长期保留的内容，聊天记录本身不会被悄悄写入 `localStorage`。

错误码（写钩子 / 看审计 / 排查失败时用得上）：

| 码 | 什么时候出现 |
| --- | --- |
| `ACTION_NOT_FOUND` | 模型调了一个不在清单里的 id（「未注册不兜底」的直接表现） |
| `ACTION_UNAVAILABLE` | 动作存在但此刻不可用（**原因**跟在错误信息里） |
| `PERMISSION_DENIED` | 确认被拒 / 没有确认通道 / 确认超时 |
| `HANDOFF_FAILED` | 没有人工接力通道；或用户点了「我已完成」但 `expect` 不成立 |
| `HANDOFF_CANCELLED` | 用户取消人工步骤 |
| `HANDOFF_TIMEOUT` | 等待人工步骤超时 |
| `INVALID_ARGS` / `INVALID_PARAMS` | 参数不是合法 JSON / 缺必填参数 |
| `HOOK_BLOCKED` | 你自己的钩子（`hooks`）拦下的 |
| `EXECUTION_FAILED` | 原语执行时抛错（复合动作的 `steps` 为空也走这一条） |
| `STEP_FAILED` | 复合动作的某一步失败（错误里带逐步账本 + 「前几步已经生效」；可安全重试时带 `resume`，见 §3.10 / §3.13） |
| （成功时不是错误码） | 成功结果里带 `action: { id, description }`：这次执行的是什么、它做了什么 |
| `LOOP_DETECTED` | 同一个动作被反复调用，框架拦住防打转 |

**为什么未注册不兜底**：兜底（猜选择器、从 DOM 猜字段）在 demo 里看起来很聪明，在真实项目里是**幻觉的来源**。
动作猜错只是点不动（用户看得见），数据猜错是**模型用错的事实回答用户**（没人看得见）。所以框架宁可说「没有这个能力」。

---

**带参数的动作，执行前会先过一道参数关**（3.5）。顺序是 **查动作 → 解析参数 → 校验参数 → 权限决策 → 可用性 → 执行**：
参数关排在权限关**前面**，所以「少了 `position`」不会先弹一次确认再报错（那次确认就白问了）；
过了参数关才轮到确认闸门，而且人看到的就是规整后的参数（`"3"` 已经变成 `3`）——
**人和真正执行的是同一份**。

## 12. 反模式与 FAQ

| 反模式 | 为什么错 | 改成 |
| --- | --- | --- |
| `desc: '按钮'` / `desc: '操作'` | 模型只能靠 `desc` 判断这个动作是什么 | 写清「点了会发生什么」+ 关键前提 |
| 列表项不写 `id` | 自动 id（`tool_1`）没法让模型稳定指人 | `动词@行id`（`remove@t4`） |
| 用 `v-if` 藏「暂时不能点」的按钮 | 模型以为「页面没这功能」，转头告诉用户做不到 | 留着元素 + `available: () => '原因'` |
| 把整个 store 暴露成状态 | token 花在没人看的字段上，还可能带敏感数据 | 只暴露对判断有用的几个值 |
| 把 `createdAt` 之类塞进 `v-record` | 每行都占 token，几乎不参与判断 | 用完整写法挑字段 |
| 危险动作忘了 `kind: 'danger'` | 默认策略下会被静默执行 | 破坏性动作标 danger（或全局 `defaultApproval=kind`） |
| 在 `VITE_AGENT_SYSTEM_PROMPT` 里重写操作规则 | 覆盖掉框架规则后模型会开始编 id | 只写「你是谁、什么口吻」 |
| 给每个列表行加「上移 / 下移」动作 | 行数一多动作就爆（`O(行 × 2)`），挪 N 位还要走 N 轮 | 一条带参数的 `reorder { item, position }`（3.5），人和拖拽调的是同一个函数 |
| 把动作流水画进用户看的对话 | `composer_text{"text":…}` / `ok` 一行行刷，用户看不懂还盖住人话 | 对话留人话 + 「正在执行」指示；细节去「运行」（`toActivityRows`） |
| 面板代码进生产 | 调试面板会把快照摊给用户看 | `<AgentPanel>` / 演示控制台只留在 demo |
| 把「清筛选 → 搜索 → 开弹窗 → 填 → 保存 → 清搜索」写成 6 个动作，让模型自己拼 | 顺序在模型手里：6 轮往返、会漏步、失败常从头再来（前几步重复生效）、确认闸门要问 6 次 | 写成一条流程 `steps`（§3.10）；顺序写死的事就别交给模型 |
| 流程里塞条件判断（「如果 A 就做 X 否则 Y」） | 这一版没有条件 / 循环，硬造只能靠函数逃生口，可读性与可审计性都会掉 | 让模型做完一步、看过 `changed` 再决定下一步 |
| 滚动之后自己 `await new Promise(r => setTimeout(r, 500))` 再操作 | 猜时长（机器快慢不一），而且框架已经在做这件事 | 直接写业务代码；`settle` 会等页面停下来（§3.9）。要等**业务**结果才用 `expect` |
| 页面有个永不停歇的动画时抱怨 agent 每步都慢 | `settle` 会等到 600ms 超时才走 | 那是刻意的取舍（不挂死）；把动画关掉，或在那个动作上写 `expect` 说清该等什么 |

常见问题：

- **模型说错「第一条」是哪条？** 检查那一行有没有 `v-record`：记录的顺序是**页面顺序**，没有记录它就只知道动作。
- **模型说「`remove@t4` 这个动作不存在」？** 清单里同类行内动作已经折叠成 `remove(record)` 了（3.6），
  它该填 `record` 而不是点名 id。若它还在点名，多半是那一行没有 `v-record`（折叠没发生）。
- **模型一直想缩小搜索范围？** 说明它看不到当前筛选 / 搜索值 → 加 `useAgentState` 暴露视图（第 6 章）。
- **模型点了但界面没反应？** 看浮窗「运行」里的保真度提示；如果是 `low`，给这个动作补 `run`（第 3.2 节的 ③）。
- **想知道它到底填了什么参数？** 浮窗「运行」里每一步都带着模型**原样给的参数**（对话里不刷这些流水）。
- **怎么知道一步到底生效没有？** 看那一步的 `changed`（浮窗「运行」里写作「变更：…」）：
  说得出改了哪一行的哪个字段 / 删了哪几行 / 顺序变没变；`observed: false` + 告警表示
  **快照里没观察到变化**（可能这步本来就没效果，也可能它改的是没暴露的数据）。
- **模型说「我没做 / 没找到目标」，但界面明明变了？** 先看那条动作的 `desc` 是不是太空（回执就是它）；
  框架已经把 `action: { id, description }` 放进成功结果里，模型再改口就是它没读结果 —— 换更明确的说法或者模型的锅。
- **动作太多，上下文被截断？** 用 `v-scope` 划区域 + 搜索 / 筛选收敛（第 4.2 节），行数据用 `v-record`（第 5 章）。

---

## 13. 能力对照表 & 更新规则

### 13.1 能力 → 案例 → 详细文档

| 能力 | 教程位置 | 案例 | 设计文档 |
| --- | --- | --- | --- |
| 元素级声明 `v-tool` | §3 | `cases/013-vue-todo-agent` | `archive/004…` |
| **带参数的动作（`params`）** | §3.5 | `cases/018-vue-todo-sort` | `docs/PERCEPTION-01.md` §14 |
| **行内动作折叠**（同类 → 一条带 `record` 参数的动作） | §3.6、§5.1 | `cases/018-vue-todo-sort` | `docs/PERCEPTION-01.md` §15 |
| **变更证据**（成功回执带执行前后 diff + 「无变化」告警） | §11、§12 | `cases/019-vue-todo-evidence` | `docs/PERCEPTION-01.md` §16 |
| 保真度 / 目标自动定位 | §3.2 ③、§11 | `cases/007…`（archive） | `docs/ARCHITECTURE.md` |
| 可见性裁剪 + `available` 原因 | §4 | `cases/006…`（archive） | `docs/PERCEPTION-01.md` §10 |
| **原生禁用与业务原因合并**（`disabled` / `inert` / 遮挡 + `available` 字符串一起进快照） | §4.1、§4.3 | `cases/047-vue-onboarding-wizard` | `packages/vue/test/availability.test.ts` |
| `v-scope` 区域 + 探索动作 | §4.2 | `cases/006…`（archive） | `docs/PERCEPTION-01.md` §11 |
| **区域语义 / 页面结构**（`role` / `description` / 自动父级 / 页面顺序；动作带区域路径，提示词自动带区域树） | §4.2.1 | `cases/026-vue-regions` | `docs/PERCEPTION-01.md` §25 |
| 层叠（弹窗遮罩下的动作不可用） | §4.1 | `cases/015-vue-order-admin-overlay` | `docs/PERCEPTION-01.md` §11 |
| 行数据 `v-record`（读与写对称） | §5 | `cases/017-vue-todo-records`（订单版 `016`） | `docs/PERCEPTION-01.md` §13 |
| 状态暴露 `useAgentState` / `useAgentStoreState` | §6 | `cases/010-vue-order-admin-state` / `cases/039-vue-store-state` | `docs/STATE-01.md` |
| **Pinia / Vuex 状态视图**（字段白名单；Pinia 读 store、Vuex 读 state → getters；selector 逃生口；字段错误接入期即报；返回注销函数） | §6.1 | `cases/039-vue-store-state` | `website/vue/state-exposure.md`、`website/reference/core-declarations-actions-records-regions-state.md` |
| 一个标签接完 `<AgentDock>` + 配置分层 | §7.1、§9.4 | `cases/014-vue-todo-dock` | `docs/AGENT-01.md` |
| **用户记忆与自定义 Skill**（个人设置页签；检查 `localStorage` 可读写；记忆默认关闭，明确“记住”请求可自动保存；输入自动保存、清空可撤销；Skill 按请求与安全页面标签匹配，每轮最多 3 条，也可全局启用；不改变权限；`profileStorageKey` 可按账户隔离） | §7.1 | Vue / React / Vanilla / Vue 2 共享面板实现 | `content/tutorial/REF-02-agent-runtime-sessions-context-limits.zh.md` |
| **界面语言与主题 `@plingjs/ui`**（默认英文；Vue / React / Vanilla 共用；运行时 `setLocale` / `setTheme`；`auto` 跟随系统；`--pling-*` token；`classNames` 样式挂钩；业务文案不被翻译；模型侧脚手架固定英文；中文界面在系统提示末尾追加中文回答约束，下一条消息生效） | §7.4 | `cases/071-vue-english-ui`、`cases/074-cross-adapter-ui-theme` | `website/operations/theme-locale-and-accessibility.md`、`website/reference/ui-messages-theme-locale.md` |
| **内联会话与智能动作入口**（`<AgentInline>` 参与页面布局；`v-task` / `pling.ask()` 只做人→agent 的任务入口、不进工具清单；多个入口共享一段历史；无 surface 显式失败） | §7.1.1 | `cases/072-vue-inline-smart-actions` | `website/operations/add-the-assistant-ui.md`、`website/reference/vue-3-adapter.md` |
| **侧边栏外壳**（`<AgentDock layout="sidebar" side="left \| right">`；右下水平入口 / 可切换旧版中线标签；`launcherLabel` 自定义文案；复用同一个 `AgentInline` runtime；收起保留历史；不自动 push 页面；≤720px 退化浮层；CSS 变量调宽） | §7.1、§7.1.1 | `cases/073-vue-agent-sidebar` | `website/operations/add-the-assistant-ui.md`、`website/reference/vue-3-adapter.md` |
| **聊天消息 Markdown 渲染**（助手说明 / 最终回复格式化；原始 HTML 关闭；用户输入保持纯文本） | §7.2 | Vue 适配器测试 | `website/reference/ui-messages-theme-locale.md` |
| 「运行」账本：动作 / 参数 / 结果（对话里不刷流水） | §7.1、§9.2 | `cases/017-vue-todo-records` | `docs/PERCEPTION-01.md` §12 |
| **诊断读数收进运行**：模型 / 上下文 / `本轮 N/maxTurns` / `累计 N 次调用`（清空归零），对话页只保留安全提示 | §7.1 | `cases/073-vue-agent-sidebar` | `docs/PERCEPTION-01.md` §12 |
| 每步最小间隔（动作像人做的） | §9.1 | `cases/015-vue-order-admin-overlay` | `docs/PERCEPTION-01.md` §12 |
| 确认闸门 / approval 解析 | §8 | `cases/013` / `014` | `docs/AGENT-01.md` |
| 迁移成本量化 | —— | `cases/011-vue-legacy-migration` | —— |
| **存量 Vue 迁移主路径**（入口 + `<AgentDock>` + 控件声明；不重写业务函数、不要求 store；未声明控件只诊断不兜底） | §2、§3、§7.1 | `cases/048-vue-migration-checklist` | `website/vue/migrating-an-existing-vue-app.md` |
| **委托凭证生命周期参考**（后端签发 / introspect / 轮换 / 撤销；token 只存哈希，安全视图映射为 `SurfaceSession`；跨用户、过期、撤销、scope 越权 fail-closed） | §10.3 | `cases/049-vue-delegation-credentials` | `cases/049-vue-delegation-credentials/docs/TUTORIAL.md`、`website/reference/surface-protocol.md` |
| **委托凭证撤销广播**（按用户隔离的 SSE；revoke / refresh 广播安全事件；事件流暂停时由 introspect 兜底；token 不进入事件） | §10.3 | `cases/050-vue-delegation-revocation` | `cases/050-vue-delegation-revocation/docs/TUTORIAL.md`、`website/reference/surface-protocol.md` |
| **委托凭证多实例方案**（共享持久化、签名 Cookie、跨进程事件日志；A 签发 / B 调用 / A 撤销 / B fail-closed；实现不进入核心包） | §10.3 | `cases/051-vue-delegation-multi-instance` | `cases/051-vue-delegation-multi-instance/docs/TUTORIAL.md`、`website/surface/surface-basics-describe-and-invoke.md` |
| **委托凭证集成包**（`@plingjs/delegation`：store / event / identity port、内存适配器、浏览器客户端、Web HTTP+SSE handler、SurfaceSession 映射；`@plingjs/delegation/testing` 提供 store / event bus 适配器一致性套件；`publish()` 支持异步 outbox；052 用双实例验证包化后仍 fail-closed） | §10.3 | `cases/052-vue-delegation-package` | `packages/delegation/README.md`、`cases/052-vue-delegation-package/docs/TUTORIAL.md`、`website/reference/delegation-and-trust-boundaries.md`、`website/operations/deploy-to-production.md` |
| **生产适配器参考**（Postgres store：token 哈希、refresh / revoke 与 outbox 同事务；outbox 总线按实例游标分发；Redis 固定窗口限流 + 原子防重放；PGlite 默认真实 SQL，pg / ioredis 集成测试按环境开启） | §10.3 | `cases/053-node-delegation-production-ports` | `cases/053-node-delegation-production-ports/docs/TUTORIAL.md`、`docs/PRODUCTION-01.md` |
| **期望 `expect` / `waitFor`**（异步动作等它真的发生再下结论；`EXPECTATION_FAILED`） | §3.8 | `cases/021-vue-todo-waitfor` | `docs/PERCEPTION-01.md` §19 |
| **落定升级**（`settle` 等页面停下来：平滑滚动 / 动画 / 惯性；业务侧不用写等待） | §3.9 | `cases/022-vue-order-scroll` | `docs/PERCEPTION-01.md` §20 |
| **语义化滚动动作**（`scroll_orders { position }`：一条动作管全部，比 `pling_scroll_*` 滚一屏便宜） | §3.9、§4.2 | `cases/022-vue-order-scroll` | `docs/PERCEPTION-01.md` §20 |
| **复合动作**（`v-tool` 的 `steps`：一次业务操作 = 1 个 tool，逐步解析 / 一次确认 / 一份证据 / 失败如实） | §3.10、§8、§11 | `cases/023-vue-order-flow` | `docs/PERCEPTION-01.md` §21 |
| **复合动作接真模型**（清单标签 + 系统提示第 13 条；`.env.local` 配 `VITE_AGENT_*`；opt-in 用例） | §3.10 | `cases/023-vue-order-flow` | `docs/PERCEPTION-01.md` §21.8 |
| **参数语义**（`values` / `options` / `min` / `max` / `minLength` / `maxLength` / `pattern` / `format: date`；动态值域随数据刷新；执行前校验） | §3.11、§3.5 | `cases/024-vue-order-params` | `docs/PERCEPTION-01.md` §22 |
| **单元素操作序列**（hover 原语 + 拖拽 / 上传 / 日期选择器 / 图表点选写成 `steps`；上传走业务注入；`v-record` 提供变更证据） | §3.12 | `cases/025-vue-workspace-sequences` | `docs/PERCEPTION-01.md` §23 |
| **流程失败续跑**（`STEP_FAILED.error.resume` + `pling_resume_flow`；执行前失败可直接续跑，执行后失败需 `idempotent: true`；只从失败那一步继续） | §3.13 | `cases/025-vue-workspace-sequences` | `docs/PERCEPTION-01.md` §24 |
| **人工接力 `handoff`**（验证码 / 滑块 / 本人复核交还给人；不执行 `run`、不叠加确认、`expect` 验收、事件与「运行」留痕） | §3.14、§8.1 | `cases/027-vue-handoff` | `docs/PERCEPTION-01.md` §26 |
| **页面反馈 `v-feedback`**（`message` / `field` / `severity` / 区域路径；`role=alert` / `role=status` / `aria-live` / `aria-invalid` 自动收集；反馈进 `changed`；系统提示第 16 条） | §3.15、§11 | `cases/028-vue-feedback` | `docs/PERCEPTION-01.md` §27 |
| **页面身份 `page`**（自动读路径 / 标题 / 路由名 / 参数；Vue Router 零配置自动探测；query 白名单；路由变化进 `changed`；跨页先确认导航结果） | §3.16、§11 | `cases/029-vue-route-identity` / `cases/030-vue-router-zero-config` | `docs/PERCEPTION-01.md` §28 |
| **薄 Node 网关 `@plingjs/server`**（服务端密钥 / 鉴权钩子 / 上游固定 / 审计 / 限额 / SSE 透传；不搬循环） | §10.1 | `cases/031-vue-node-gateway` | `website/operations/connect-a-model-gateway.md` |
| **两层有界重试 + 观测**（网关与浏览器同名预算；429 / 5xx / 网络与响应头超时可重试；`retryExhausted` 阻止预算相乘；telemetry 记录重试次数、耗尽与失败原因） | §9.2、§9.3、§10.1 | `cases/031-vue-node-gateway` | `website/operations/connect-a-model-gateway.md`、`docs/ROADMAP.md` |
| **交互声明覆盖率诊断**（Vite dev 首次挂载自动提示；`pling.inspectCoverage()` + `<AgentPanel>` 查明细；只读扫描直接声明 / L1 派生 / 容器级关联 / 只定位 / 未声明控件；定位目标单独计数，不注册动作） | §7.3 | `cases/032-vue-coverage` | `website/operations/test-and-debug-capabilities.md`、`website/reference/core-declarations-actions-records-regions-state.md` |
| **页面 agent 评测集**（`runEvaluation()`：动作过程 + 回答事实 + 工具错误预算 + `verify` 业务结果；`formatReport()`；脚本 / 真模型共用一套 cases） | §10.2 | `cases/033-vue-agent-eval` | `docs/PERCEPTION-01.md` §30 |
| **长列表视口外记录（S12）**（`recordIds` / `offscreenRecordActions`；折叠模板覆盖不可见成员；执行前 `reveal` → `settle` → 复查） | §3.17、§4.1、§5.3 | `cases/034-vue-order-offscreen` | `docs/PERCEPTION-01.md` §31 |
| **存在感（S13）**（执行时自动高亮真实目标；handoff 期间持续高亮；`presence` 一个开关；`render` 自定义画法；不挡操作 / 不进快照） | §3.18 | `cases/035-vue-presence` | `website/operations/add-the-assistant-ui.md` |
| **定位目标与分步人工引导（S17）**（`pling_locate` 可指向动作或独立 `v-guide-target`；定位目标进入只读快照，不进入可执行动作清单；`handoff.steps` 显示进度与逐步高亮；完成仍统一走 `expect`） | §3.14、§3.18 | `cases/040-vue-guided-handoff`、`cases/082-vue-bingcao-admin-pling-workflows` | `website/concepts/approval-and-human-handoff.md`、`website/reference/agent-runtime-sessions-context-limits.md` |
| **敏感数据（S14）**（`sensitive` 四模式：hidden / masked / token / hint；token 执行前还原；出站反向脱敏覆盖回执 / 错误 / 反馈；`v-record` 与 `useAgentState` 同一条管线） | §3.19 | `cases/036-vue-order-sensitive` | `docs/PERCEPTION-01.md` §32 |
| **函数级工具（S15）**（`useAgentTool`：没有 DOM 元素的工具；复用参数 / 敏感值 / 确认 / 审计 / 事件；返回值进回执 `data`；组件卸载自动注销） | §3.20 | `cases/037-vue-function-tools` | `website/vue/function-level-tools.md` |
| **工具钩子（S16）**（`HookRegistry`：执行前拦截 / 执行后替换结果；应用级 `createPling({ agent: { hooks } })` 或 `<AgentDock :hooks>`；`HOOK_BLOCKED` 进事件流） | §9.2.1 | `cases/038-vue-tool-hooks` | `website/reference/agent-runtime-sessions-context-limits.md`、`website/reference/agent-runtime-sessions-context-limits.md` |
| **React 适配器（M4.1 / M4.2）**（`createPling` / `PlingProvider` / `usePlingTool` / `useAgentTool` / `usePlingRecord` / `usePlingScope` / `usePlingState` / `exposePlingState`；ref 挂载即注册、卸载即注销、闭包最新；`AgentDock` / `AgentChat` 复用 agent 层，含对话 / 运行 / 确认 / 人工接力；可见性 / 遮挡裁剪、存在感、handoff 与 L1 派生复用 `@plingjs/dom` / core；`derive` / `pling.derived()`） | §3.21 | `cases/056-react-todo-basic`、`cases/057-react-todo-derived` | `website/react/index.md`、`website/reference/react-adapter.md` |
| **原生 JS 适配器（M4.3）**（`createPling` / `tool` / `action` / `record` / `scope` / `state` / `dock`；元素挂载后显式声明并返回解绑函数；执行 / 可用性 / 可见性 / 存在感复用 core / dom；DOM 先存在时的派生让路；浮动问答入口复用 agent 的会话 / 确认 / 接力 / 运行 / 限额） | §3.22 | `cases/058-vanilla-todo-basic` | `website/vanilla/index.md`、`website/reference/vanilla-jquery-adapter.md` |
| **跨适配器一致性契约（M4.4）**（同一份业务在 Vue / React / Vanilla 上投影出同一组动作与记录；同名记录按 id 区分；未知动作 / 不可用 / 参数错误 / 危险确认同一套错误与请求；卸载清理；三端真实问答入口的流式收口与取消；`pling.dock()` 是原生浮窗唯一公开入口） | §3.23 | `cases/059-cross-adapter-contract` | `website/concepts/how-pling-works.md` |
| **混合框架页面（M4.5）**（`createPlingPage()` + `shared`；三个适配器共用一份 registry / scopes；一个 dock 连续操作多个岛；单岛卸载隔离；跨岛 id 冲突 fail-closed；适配器销毁不销毁页面 scopes） | §3.24 | `cases/060-mixed-framework-page` | `website/reference/continuity-and-projection.md` |
| **页面身份命名空间（M4.6 + M4.8 + M4.9）**（`createActionNamespace()`；`createPling({ namespace })`；动作 / 记录 / 区域 / 状态 key / 反馈 id / 指引目标自动落成 `vue/*`；反馈 scope 同步补全；行内动作的 action 头与 record 引用分别补全；handoff 高亮绑定时固化；带 `/` 的 id 视为完整引用；续跑动作保留固定 id；DOM 标记与派生动作同源） | §3.25 | `cases/061-mixed-framework-namespaces`、`cases/063-mixed-framework-key-namespaces`、`cases/064-vue-feedback-guide-namespaces` | `website/reference/continuity-and-projection.md`、`website/reference/core-declarations-actions-records-regions-state.md`、`website/concepts/approval-and-human-handoff.md` |
| **MPA 整页导航连续性（M4.7）**（`continuity: "tab"` 或对象配置；同标签页 / 同 origin 的 `sessionStorage` 检查点；恢复目标 / 历史 / 事件 / 页面身份 / 开始页；系统提示按新页面重建；截断 tool call 补「结果未知」；审批与人工接力不恢复；敏感真值不落盘；`resume: "ask" \| "auto" \| "off"`，默认 ask；auto 只消费一次且仍走确认闸门；`returnOnDone` 完成后同源返回一次，默认关闭；`ContinuityStore` 可替换） | §3.26 | `cases/062-mpa-continuity` | `website/concepts/task-continuity-across-pages-and-tabs.md`、`website/reference/continuity-and-projection.md` |
| **跨上下文任务驻留（M4.11 + M4.12）**（`scope: "tab" \| "browser" \| "remote"`；检查点 + 执行租约；浏览器实现 `localStorage` + `BroadcastChannel` + Web Locks，缺 Web Locks fail-closed；远程实现注入 `ContinuityAuthority`，用认证用户、服务端时间与原子租约跨设备；`@plingjs/continuity-http` 提供 HTTP authority / Web handler / `ContinuityBackend` port，`/testing` 提供内存后端与 `run/assertContinuityBackendConformance`；Postgres 行锁参考见 070；`tasks()` / `follow()` / `takeover()` / `fork()`；`compareAndSwap(expectedRevision)` 防丢写；旧 owner 失权即 abort、清审批 / 接力队列、停止写检查点并补 `notice`；follower 直接发送自动 fork） | §3.27 | `cases/067-cross-tab-continuity`、`cases/068-cross-tab-fork`、`cases/069-cross-device-continuity`、`cases/070-node-continuity-postgres` | `website/concepts/task-continuity-across-pages-and-tabs.md`、`website/reference/continuity-and-projection.md`、`docs/CONTINUITY-02.md` |
| **页面投影（M4.10）**（open Shadow DOM 组合树：祖先 / 包含 / 查询 / 命中测试；同源 iframe：`sharePlingPageWithFrame()` 显式共享、`waitForPlingPageFromParent()`、矩形 / 点坐标逐层投影、跨层滚动、页面身份先写者拥有；closed shadow root 与跨域 iframe 不穿透） | §3.28 | `cases/065-vue-shadow-dom-projection`、`cases/066-vue-iframe-projection` | `website/concepts/projection-shadow-dom-and-iframes.md`、`website/reference/continuity-and-projection.md`、`docs/PROJECTION-01.md` |
| **引导任务（任务层）**（`TaskDefinition.objective` / `constraints` / `successCriteria`；`TaskField.recommended` / `agentWritable` / `min` / `max` / `minLength` / `maxLength` / `pattern` / `validate`；`pling_start_task` / `pling_update_task` 工作记忆；`pling_focus_field` / `pling_review_task` / `pling_propose_save` / `pling_cancel_task` 页面控制工具，仅在 `guide.agent` 显式声明时可用；`TaskController` / `TaskRunSnapshot`；确定性 `steps` 或 Agent `prompt`；`TaskBinding` / `requiresRecord`；`lookup` / `searchAction` / `registerTaskLookupActions`；`collecting → ready → planned → running → waiting → verifying → done / failed / cancelled`；任务级确认与动作审批分离；`handoff`；写入后回读；Surface `tasks` 只描述、不授权） | §3.29 | `examples/demos/course-workspace*`（原生 JS / Vue 3 / React / React 16.3 / Vue 2.7） | `website/concepts/tasks-references-and-guided-execution.md`、`website/reference/guided-task-api.md`、`docs/TASK-01.md` |
| **外部 Agent 能力面（实验）**（`@plingjs/surface`：`describe` 能力清单 + 有界上下文，`invoke` 原样走 executor；allowlist、行内折叠、版本校验、未暴露能力 fail-closed；不含传输 / 通用 DOM） | §10.3 | `cases/041-vue-order-surface`（双标签页 + 页面侧确认） | `docs/SURFACE-01.md`、`website/surface/surface-basics-describe-and-invoke.md` |
| **Surface 会话与生产闸门（实验）**（已验证 `SurfaceSession`；`expose ∩ session.scope`；缺失 / 过期 / 撤销 fail-closed；按会话 `rateLimit`、`invoke` 防重放、只记元数据的 `onAudit`；`rateLimit.limiter` / `replay.guard` 可注入分布式适配器，故障 fail-closed） | §10.3 | `cases/044-vue-order-approval-issued`（身份 / 审批参考）+ `packages/surface/test` | `website/reference/surface-protocol.md`、`docs/SURFACE-01.md`、`docs/PRODUCTION-01.md` |
| **Surface 审计落库（实验）**（`onAuditError(error, event)` 让审计失败可观测；`createPostgresSurfaceAuditSink` 参数化写 `surface_audit`，单实例串行队列 + `flush()`；只存元数据，不存 input / 正文 / token / 敏感值） | §10.3 | `cases/054-node-surface-audit-log` | `website/reference/surface-protocol.md`、`cases/054-node-surface-audit-log/docs/TUTORIAL.md` |
| **审批与审计关联（实验）**（`execute(id, args, context)` 提供 request / capability / record / session；`approval.id` 只写审计、返回前剥离；按完整绑定查已消费 challenge；关联失败不改变业务，审计留 `approval_id = null` 并告警） | §10.3 | `cases/055-node-approval-audit-link` | `website/reference/surface-protocol.md`、`docs/PRODUCTION-01.md`、`cases/055-node-approval-audit-link/docs/TUTORIAL.md` |
| **进程外 Agent / MCP（实验）**（loopback WebSocket + stdio MCP；三个工具；`pending_approval` → 页面真人确认 → `approval_status`；无代批准工具；wire 参数不泄露敏感真值） | §10.3 | `cases/042-vue-order-mcp` | `docs/SURFACE-01.md`、`website/surface/surface-basics-describe-and-invoke.md` |
| **一次性审批回执（实验）**（用户会话 grant → opaque token → consume；绑定 request / capability / record / argsHash / user / agent / session / expiry；token hash 存储、一次消费、重放 / 过期 / 绑定不一致 fail-closed；Agent 无 token） | §10.3 | `cases/043-vue-order-approval` | `docs/SURFACE-01.md`、`website/surface/surface-basics-describe-and-invoke.md`、`website/reference/surface-protocol.md` |
| **后端签发的一次性审批回执（实验）**（页面提交草稿 → 后端生成 challengeId / challengeToken 并保存绑定 → grant 只接受 challenge 凭证 → consume 只接受 token + challengeId；页面只展示 challengeId；token 不进入 Surface / 桥 / MCP / 聊天） | §10.3 | `cases/044-vue-order-approval-issued` | `cases/044-vue-order-approval-issued/docs/TUTORIAL.md`、`docs/SURFACE-01.md` |
| **零后端的信任分层**（同一份 `v-tool` 解析 `none` / `ask` / `ask-always`；`defaultApproval: kind` + `confirm: false` 精准放行；`danger` 永远每次问；044 降级为可选高保证档） | §8.4 | `cases/045-vue-trust-tiers` | `cases/045-vue-trust-tiers/docs/TUTORIAL.md`、`docs/TRUST-01.md`、`website/concepts/approval-and-human-handoff.md` |
| 注入的 `run` 会被 `await`（写 `async` 的 run 不再被当成同步的） | §3.8 | `cases/021-vue-todo-waitfor` | `docs/PERCEPTION-01.md` §19.2 |
| **L1 自动派生**（不写声明也有一批动作，标 `source: derived`；Vue / React 共用 `@plingjs/dom` 规则） | §3.7 | `cases/020-vue-todo-derived`、`cases/057-react-todo-derived` | `docs/PERCEPTION-01.md` §18 |
| 派生 / 声明的区分（模型清单里的 `derived` 标签、面板与审计可分辨） | §3.7、§11 | `cases/020-vue-todo-derived`、`cases/057-react-todo-derived` | `docs/PERCEPTION-01.md` §18 |
| 命名统一为 `Pling`（包名 `@plingjs/*`、API `createPling` / `usePling` / `PlingOptions`、动作 id `pling_reveal_*` / `pling_scroll_*`、key `pling:*` / `PLING_KEY`） | §1、§2 | 全部案例 | `docs/BRAND.md` §4 |

### 13.2 维护这份教程的规则

1. **框架加能力 = 这里加一节**：在第 3–10 章找最合适的位置补（并在 §13.1 记一行）。
2. **每个例子都要能跑**：例子只从 `cases/` 里抄，写在哪个案例就标出文件名；为了讲清概念改写过的（比如「状态暴露用在 Todo 上」）要在注释里标注来源，别写「假设你有……」。
3. **区分「怎么用」和「为什么」**：用法进 §3–§10，理由进 §11 / 设计文档；不要混在一段里。
4. **改 API 名 / 默认值 = 同一 PR 里改这份文档**（§3.1 字段表、§9.4 配置表最容易被改漏）。
5. **每章末尾给一句判据**（「什么时候该用它」），而不是只列参数。
6. 教程里的**数字**（默认 30 条记录 / 动作清单上限 40 条（**折叠之后**）/ 间隔 300–800ms）以代码为准：
   `packages/core/src/registry.ts`（`DEFAULT_RECORD_LIMITS`）、`packages/agent/src/prompt.ts`（`renderPageContext` 默认值）、
   `packages/agent/src/config.ts`（`DEFAULT_AGENT_CONFIG` / `DEFAULT_LIMITS`）。

> 版本节奏：`docs/INDEX.md` 的「能力 → 来自哪一版」表是唯一的版本账本；这份教程只讲**当前**形态。
> 想看某一版为什么这么改，去那个案例的 `docs/TUTORIAL.md`。
