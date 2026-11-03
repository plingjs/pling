# 自动派生：何时适合复用 DOM 线索

> 前置：`cases/019-vue-todo-evidence`（同一份 Todo + 变更证据）。
> 这一版的业务代码**只少了 5 个 `v-tool`**，其余逐字节相同。
> 框架怎么用看主教程 [`docs/GUIDE.md`](../../../docs/GUIDE.md) §3.7；
> 为什么这么设计看 [`docs/PERCEPTION-01.md`](../../../docs/PERCEPTION-01.md) §18。

## 介绍

### 到 019 为止，每个可操作的元素都得写一行

Pling 的能力是**元素级声明**的：想点一个按钮，就在那个按钮上写 `v-tool`。
这让业务代码改动很小（注册进 agent 的成本 ≈ 加一个属性），但**不是零**，而且量级不划算：

```
声明量 = O(行 × 每个行的动作)
```

019 的 Todo 一共 18 个 `v-tool`，其中 8 个挤在 `TodoItem.vue` 一个文件里。
订单案例（016）的 42 行列表，按同样写法是 126 个 id。**没人愿意手写这些。**

### 这一版给出的东西

```diff
- const pling = createPling();
+ const pling = createPling({ derive: true });
```

```diff
  <button
    class="item__btn item__btn--danger"
    type="button"
    @click="todos.remove(todo.id)"
-   v-tool="{ id: `remove@${todo.id}`, kind: 'danger', desc: `删除待办「${todo.text}」（不可逆）` }"
  >
    删除
  </button>
```

框架自己认出来：这是个 `<button>`，文案是「删除」，它在这一行的 `v-record` 里 → 登记成 `remove@t4`。

**删掉了 5 个**（`save@` / `cancel@` / `edit@` / `remove@` / `reset`），派生补上 13 个动作
（4 个按钮 × 6 行里常驻的 2 个 + 编辑态的 2 个 × 1 + 底部 1 个）。
**剩下 13 个 `v-tool` 一个都没动** —— 它们属于「派生还不该碰」的那一类，见下面的对照表
（40 个动作里 13 个不用写了：行内按钮随行数增长，省下来的量也跟着长）。

## 快速上手

```bash
pnpm install
cp .env.example .env.local                        # 想用真模型就填 VITE_AGENT_API_KEY
pnpm --filter @plingjs/case-020-vue-todo-derived dev   # 打开 /demo/
```

1. 右下角浮窗点「删除第二条」→ 业务真的少了一条；
2. 打开右上角「演示控制台」，看 `pling.derived().ids()`：
   `edit@t1, remove@t1, …, edit@t6, remove@t6, reset`；
3. 把演示控制台看成一块**没有** `data-pling-ignore` 的普通 UI —— 它的「展开 / 收起」按钮就会进清单
   （这就是那个属性的用处，见「详细功能 4」）。

## 详细功能

### 1. 认什么：只有原生可点元素

| 选择器 | 为什么 |
| --- | --- |
| `button` | 002 的结论：DOM 模拟对「原生元素 + 直接绑定」可靠 |
| `a[href]` | 同上；说明会写成「点击链接「文档」（会跳到链接地址）」 |
| `input[type=submit\|button\|reset]` | 三兄弟和 button 等价；`value` 就是它的文案 |

**刻意不收** `[role="button"]`：`el.click()` 在 `<div role="button">` 上**不报错、也不做事**（002）。
一个静默失效的动作混进清单，比清单短更糟 —— 模型会以为它做过了。

### 2. id 与说明怎么来

| 从哪来 | 规则 |
| --- | --- |
| 文案 | `aria-label` → `title` → 可见文本 → `value` → `name`/`id`；都没有就跳过（并告警） |
| id 的动词 | 一张小词表：`删除`→`remove`、`保存`→`save`、`重置`→`reset`…… 命中不了就用 `click`（`<a>` 用 `link`） |
| 行身份 | 最近的 `v-record` 祖先 → `remove@t4`；没有行上下文就 `save`（重名才退化成 `save_2`） |
| 说明 | `点击「删除」`；**只有文案本身**，不含「不可逆」「已完成时不可用」这类语义补充 |
| 危险性 | 文案命中 `删除 / 清除 / 清空 / 重置 / …` → `kind: "danger"`（确认闸门照样拦） |

为什么 id 要猜动词，而不是直接用中文文案：模型侧的 function name 只接受 `[a-zA-Z0-9_-]`，
`删除@t4` 会被转义成一串下划线（`___t4`）—— 等于没名字。词表猜错不可怕：说明里永远带着原文案，
开发者写一行 `v-tool` 就能覆盖。

### 3. 四条让路 / 稳定规则

| 规则 | 为什么 |
| --- | --- |
| 元素自己有 `v-tool` → 不派生**它** | 显式永远赢；但**不牵连子树**（见「踩坑 1」） |
| `data-pling-ignore` 的子树不派生 | 「这一块整个别碰」的开关（demo 的演示控制台就用了它） |
| 框架自己的界面（`data-pling-ui`，即浮窗 / 面板）不派生 | 浮窗里的「清空 / 收起 / 确认」是给**人**用的按钮 |
| **id 一旦分配就不再变** | 文案从「全部完成」变成「全部取消」时只刷新说明 —— 换 id 会让模型手上的 id 半路失效 |

### 4. 让路 / 排除怎么写

```vue
<!-- 业务里某块 UI 不想让 agent 碰：写在祖先上，整棵子树都不派生 -->
<div class="debug-panel" data-pling-ignore>
  <button>清空缓存</button>
  <button>重新加载</button>
</div>
```

```ts
// 想更细：给一个自己的判断（在内置规则之后）
createPling({
  derive: {
    skip: (el) => el.classList.contains("dev-only"),
    danger: false,                      // 关掉「文案命中危险词」这个启发
    selector: "button, a[href], [role=button]",   // 改成自己的候选集（风险自负）
    observe: false,                     // 只在 sync() 时扫（测试 / 特殊环境）
  },
});
```

### 5. 什么时候扫：微任务，不是下一帧

DOM 变了（Ajax 回来、`v-if` 切换、列表重排）→ `MutationObserver` 回调 → 微任务里重扫一次。
**不用 `requestAnimationFrame`**：那样派生动作会比 `v-tool` 声明出来的动作慢一拍
（Vue 的指令 `mounted` 是同步的）——这一版的实测里，`await nextTick()` 之后 `save@t5` 还没进清单。

## API 参考

```ts
createPling({ derive: true })                 // 打开，全部用默认
createPling({ derive: { /* DeriveOptions */ } })
const pling = usePling(); pling.derived()           // DeriveController | null（没配 derive 就是 null）
```

| `DeriveOptions` | 默认 | 说明 |
| --- | --- | --- |
| `root` | 应用的**挂载点**（`app.mount` 的容器） | 不是 `document.body`：挂在应用外面的东西（Vite 错误浮层、别人的挂件）不该进清单 |
| `selector` | 见「详细功能 1」 | 候选集 |
| `danger` | 内置词表 | 传 `false` 关掉 |
| `observe` | `true` | 关掉之后只在 `sync()` 时扫 |
| `skip` | — | 追加的排除规则 |
| `onWarn` | 与 `createPling` 的 `onWarn` 同一个 | 「没有可读文案」这类开发期提示 |

| `DeriveController` | 说明 |
| --- | --- |
| `ids()` | 当前派生的动作 id（DOM 顺序） |
| `sync()` | 全量重扫（幂等） |
| `stop()` | 停掉监听并注销全部派生动作 |

元素上会留一个 `data-pling-derived="<id>"` 记号（人看 devtools / 测试断言用）。
`v-tool` / `v-record` 的记号**不写进 DOM**（它们是运行时事实，写进去会改变真实渲染结果 ——
SSR 不一致、快照测试炸、用户的 CSS 选择器多一个变量），走进程内的 `WeakSet` / `WeakMap`。

## 已知限制

- **只派生「点一下」**：输入类（`fill` / `select` / `press`）不派生 —— 它们要回答「填什么」。
- **只有原生元素**：`[role=button]`、组件库的假按钮都不派生（静默失效，见 002）。
- **说明比手写的薄**：`点击「删除」` vs `删除待办「给猫买猫粮」（不可逆）`。
  **信息量上的差别是真的**：语义补充（不可逆、前置条件、后果）派生不出来，想要就写回 `v-tool`。
- **危险词表会误伤**：`清空搜索` 命中「清空」→ 被标成 danger（于是要先确认一下）。
  019 里它仍然是手写的，就是为了这个。
- **徽标数字会进说明**：筛选按钮的文案是 `全部 6`（带计数）→ 说明里带着会变的数字。
  019 里它们也仍然是手写的。
- **默认关**：`createPling({ derive: true })` 才打开。派生的语义是**猜**的，贸然默认开
  会悄悄改变已有页面的动作清单；等它在更多真实页面上被验证过再翻。
- **不认 iframe / shadow DOM 内部的元素**（跨边界那条老账，和 `v-scope` 一样）。

## 怎么验的

```bash
pnpm --filter @plingjs/case-020-vue-todo-derived test   # 99 passed | 2 skipped
pnpm --filter @plingjs/vue test                         # 117 passed（其中 27 条是 packages/vue/test/derive.test.ts）
pnpm --filter @plingjs/agent test                       # 194 passed
```

| 断言 | 在哪 |
| --- | --- |
| 13 个派生 id，按行身份拼出来 | `test/derive.test.ts`「删掉的 5 个 v-tool 全被派生补上」 |
| 编辑 → 填文本 → 保存，**三个动作全是派生的** | 同上「调它 = 用户点那个按钮」 |
| 派生的 `remove@t4` 是 danger / `ask-always` | 同上「派生不等于免检」 |
| 输入类 / `reorder` 没有派生（对照表） | 同上「一张对照表」 |
| 规则本身：让路 / id 稳定 / 增量 / 徽标 | `packages/vue/test/derive.test.ts`（27 条） |
| 模型清单里的「派生」标签 + 折叠说明不被误改 | `packages/agent/test/prompt.test.ts` |

## 踩坑（这一版撞出来的三条，都改了框架）

1. **「祖先声明过就整棵子树不派生」是错的**。第一版规则里，`<ul class="list" v-tool="reorder">`
   是一条**容器级**语义动作（把某条挪到第几位），结果整张列表 12 个按钮全被 suppress ——
   agent 连「删除这一条」都看不到了。改成：`v-tool` 只盖住**它自己**，
   要「整块别碰」用 `data-pling-ignore`。一个容器上有动作，不代表容器里的东西不是东西。
2. **观察器用 `requestAnimationFrame` 会慢一拍**。点「编辑」之后 `save@t5` 要等一帧才出现，
   而 `v-tool` 声明的动作是同步的（指令 `mounted`）。改成微任务调度。
3. **折叠说明里的 `{record}` 替换太粗暴**。`withRecordSlot` 原本把所有 `「…」` 都换成 `{record}`，
   于是派生的 `点击「删除」` 折叠后成了 `点击「{record}」`（读起来像「点击 t4」—— 点那一行什么都不干）。
   改成**只替换各行不一致的引号片段**：声明出来的 `删除待办「给猫买猫粮」` 每行不同 → 换；
   派生的 `点击「删除」` 每行一字不差 → 不换。
