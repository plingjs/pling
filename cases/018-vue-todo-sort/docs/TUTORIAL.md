# Todo 与拖拽排序：让顺序成为可读事实

> 前置：`017-vue-todo-records` —— 模型已经**读得到**每一行（`v-record`）。
> 业务还是那个纯 Vue + 本地 state 的 Todo（014 起没换过）。
> 这一版补的是另一件事：**顺序**。

## 介绍

### 为什么「顺序」值得单独做一版

到 017 为止，模型知道每一条待办**是什么**（内容 / 是否完成 / 优先级），也知道**能做什么**
（勾选 / 编辑 / 改优先级 / 删除）。但它不知道**这些条目谁在前谁在后** —— 或者说，
它知道列表顺序，只是那个顺序*恰好*是数据和 DOM 的顺序，没人动过它。

顺序一旦变得可操作，问题就来了：

- 人拖了一下，把「给猫买猫粮」拖到了第一位。模型下一轮如果还认为「第一条是 t1」，
  它说的每一句「第一条」都是错的 —— **比不知道更糟**。
- 反过来，如果顺序是对的，模型就能做新的事：「把最上面的那条标完成」「把我刚拖到最后的那个删掉」。

所以这一版要同时成立两件事：

```
① 人拖得动        —— 纯业务（手势）
② 拖完之后模型看到的就是新顺序 —— 靠 017 的地基，一行都不用接
```

第 ② 条是这一版真正的收获：**顺序是感知，不是通知**。
记录（`v-record`）在组装快照时按**页面位置**排（`RecordDeclaration.order`），
所以 DOM 变了、快照就变了 —— 没有「同步顺序」这种代码要写，也就没有忘记同步的可能。

### 这一版顺手补了框架的一个小口子：**带参数的动作**

「把 X 挪到第 N 位」天生要**输入**。而到 017 为止，一条 `v-tool` 动作都是**原子**的 ——
`run` 只收一个值（`type` → 文本、`select` → 选项、`press` → 键名）。所以这一版给声明层加了 `params`：

```vue
<ul class="list" v-tool="{
  id: 'reorder',
  desc: '把某条待办挪到指定位置（position 从 1 开始，1 = 最前面；按完整列表算）',
  params: [
    { name: 'item', label: '哪一条（行数据里的 id，如 t4）' },
    { name: 'position', label: '目标位置，从 1 开始', type: 'number' },
  ],
  run: (args) => todos.moveTo(args.item, args.position),   // ← 整包参数；和拖拽调的是同一个函数
}">
```

写了 `params`，`run` 就收到**整包参数**；没写，就还是老规矩（原子动作收单个值）。
排序因此可以写成**列表上的一条**动作，而不是每行两个「上移 / 下移」按钮 —— 这一条就是这一版的第二个成果。
框架替开发者做的三件事（缺必填 / 不在 `enum` / 类型规整）见主教程 `docs/GUIDE.md` §3.5。

### 这一版**没有**做的（故意的）

- 没有上移 / 下移按钮 —— 一旦有了它们，页面上就多出 `O(行 × 2)` 个动作 id（列表越长越糟），
  而且「往上挪一位」这种微调要模型走 N 轮。排序这件事的正确动作形态是**一条**（上面那条 `reorder`）。
- 行内动作折叠（`remove@tX` → 一条带 `record` 参数的动作）建立在这一版已经打通的「一条动作管多行」之上。
  折叠的用法见「7. 行内动作折叠」，所以这一版同时验证 `params` 与折叠。

## 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-018-vue-todo-sort dev     # 打开 /demo/
pnpm --filter @plingjs/case-018-vue-todo-sort test    # 80 个用例（+2 个真模型用例默认跳过）
```

1. 每行最左边有一个 `⠿` 手柄，按住它拖到另一行上面 —— 松手即落位（拖动过程中就实时重排了）。
2. 看右上角控制台的「模型看到的行数据」：6 条记录的**顺序跟着变了**。
3. 打开右下角浮窗问一句「第一条是什么」——模型答的就是你拖完后的第一条。
4. 浮窗里点一下推荐指令「把『给猫买猫粮』挪到最前面」：模型调**一条** `reorder`
   （`{ item: 't4', position: 1 }`），列表顺序和人拖出来的完全一样 —— 走的是同一个 `moveTo`。

业务侧的全部改动（除了 017 就有的那一行 `v-record`）：
**一个拖拽手柄 + 一行落点 + 列表上的一条 `reorder` 声明（见「6. agent 也能排」）**。

```vue
<!-- TodoItem.vue：一个手柄（手势，不是动作 —— 所以这里没有 v-tool） -->
<span class="item__handle" draggable="true"
      @dragstart="drag.start($event, todo.id)" @dragend="drag.end()">⠿</span>

<!-- 行本身是落点 -->
<li @dragover.prevent="drag.over($event, todo.id)" @drop.prevent="drag.drop($event)">
```

## 详细功能

### 1. 顺序只写一遍：`moveToIndex`

```ts
const todos = createTodos();

todos.moveToIndex("t4", 0);   // 0 起的下标：把 t4 挪到第一个
todos.moveTo("t4", 1);        // 1 起的「第几位」：人话版，给按钮和动作（模型）用
```

- 越界**夹到两头**（`-5` → 第一位，`99` → 最后一位）：模型给的数字永远不可信，业务得自己兜；
- 真的动了才返回 `true`（原地不动 / id 不存在 → `false`）：调用方据此决定要不要记一笔审计；
- 只改数组顺序，**不重建对象**（别的字段一个都不碰，测试钉着）。

三条入口调的是同一个函数：

```
拖拽（人）        ┐
上移/下移（按钮）  ├─→ todos.moveToIndex(id, index) ─→ items.value 变 → 记录 / 动作自动跟上
agent 的排序动作   ┘
```

### 2. 拖拽为什么用 HTML5 拖放，而不是 pointer 事件

| | HTML5 拖放（这一版） | pointer 事件 |
| --- | --- | --- |
| 命中测试 | 浏览器给（`dragover` 的目标就是「拖到了哪一行」） | 自己算几何（`elementFromPoint` / 行高） |
| 触屏 | ✗ 不触发 | ✓ |
| 测试 | ✓ 派发事件即可（jsdom 里不用布局） | ✗ jsdom 没有排版引擎，量不出坐标 |

选它的直接理由是**可测**：这一版的核心链路（拖 → 顺序变 → 快照变）能在 jsdom 里跑成断言，
不依赖人的眼睛。代价是触屏不可用 —— 明确写在「已知限制」里。

拖拽的实现只有「活体重排」一条规则：悬停到某一行时**立刻**把它挪到那一行的位置，
松手只是结束手势。所以没有 Drop 时的补算，也不需要「幽灵占位图」。

### 3. 拖完之后，模型看到的顺序为什么自己就对了

```
DOM 顺序 ──(v-record 报 order)──→ RecordDeclaration.order
                                      │
                        core 组装快照时排序 ──→ records[]（给模型的那份）
```

017 已经做了「记录按页面顺序排」（因为 Vue 挂载 keyed 列表时**登记顺序是倒着的**，
不排就会骗模型）。排序是同一件事的延伸：DOM 一变，下次快照就是新的。

适配器不需要「重新登记」：它持有一份缓存的顺序表，用 `compareDocumentPosition`
逐对检查，发现某一对不再「前者在前」就重排一次 —— 拖拽正好会打破它。

**这条断言是这一版最重要的测试**：

```ts
await dragTo(wrapper, "给猫买猫粮", "读完《设计数据密集型应用》第 3 章");
expect(recordsOf(Pling).map((r) => r.id)).toEqual(["t4", "t1", "t2", "t3", "t5", "t6"]);
expect(recordsOf(Pling)[0]!.fields.内容).toBe("给猫买猫粮");
```

### 4. 拖拽 × 筛选：能拖，但位置按**完整列表**算

筛选 / 搜索只影响**看得见哪几行**，不影响列表本身。所以：

- 拖拽改的是完整列表里的位置（被筛掉的行也在那个数组里）；
- 记录也与 DOM 同一条链：**不在屏幕上的行没有记录**（`recordsTotal` 跟着变），
  切回「全部」它们就回来了 —— 这是 017 就定下的行为，不是这一版的 bug。

### 5. 状态放在哪：`provideDragSort` / `useDragSort`

拖拽状态（谁在拖、现在悬停在哪）是**一份列表一份**，用和 `useTodos` 一样的
`provide` / `inject` 套路：列表组件 `provideDragSort()`，行组件 `useDragSort()`。

为什么不由行自己管：判断「拖到了哪」需要列表的全局视角（还要拿到 `items` 的顺序）。
行只负责声明「我是起点的 `dragstart`」和「我是落点的 `dragover`」。

### 6. agent 也能排：列表上的一条 `reorder`

```ts
// TodoList.vue —— 动作声明在**列表**上，不在每一行（这就是 O(1) 的来源）
const reorder = {
  id: "reorder",
  desc: "把某条待办挪到指定位置（position 从 1 开始，1 = 最前面；按完整列表算）",
  params: [
    { name: "item", label: "哪一条（行数据里的 id，如 t4）" },
    { name: "position", label: "目标位置，从 1 开始", type: "number" },
  ],
  run: (args: { item: string; position: number }) => {
    if (!todos.has(args.item)) throw new ActionError("INVALID_PARAMS", `没有这条待办。当前是：${todos.ids.join(" / ")}`);
    todos.moveTo(args.item, args.position);   // 和拖拽同一条实现
  },
};
```

三件事值得注意：

| | 说明 |
| --- | --- |
| 参数校验在**权限决策之前** | 少了必填参数就直接 `INVALID_PARAMS`，不会先弹一次确认再告诉人「缺参数」 |
| id 不存在时报**可行动的错** | `没有这条待办。当前是：t1 / t2 / t3 / t4 / t5 / t6` —— 模型下一轮就能改对 |
| 位置从哪来 | 行数据**带序号**（`- 1. t1：…`），模型照抄序号；再配合 `moveTo` 的越界夹取，填 `99` 也只是挪到最后 |

### 7. 行内动作折叠

到第 6 节为止，动作清单还是**元素级**的：6 行待办 × 5 个行内动作 = 30 个 id（整页 40 个），
42 行订单就是 126 个。`params` 解决了「一条动作管多行」的**写法**，但没有解决**清单**——
模型看到的还是一长串 `remove@t1` `remove@t2` …，只能靠截断。

框架把同类行内动作（≥ 2 条、且那一行有 `v-record`）在清单里折成**一条模板**，模型填 `record` 指哪一行：

```
## 当前页面可执行的动作（共 40 个动作，折叠成 15 条，此处列出 15 条）
- toggle(record)（click / write）把「{record}」标记为已完成｜用 record 指定行（共 6 条：t1 / t2 / t3 / t4 / t5 / t6）
- remove(record)（click / danger / 每次都要确认）删除待办「{record}」（不可逆）｜用 record 指定行（共 6 条：…）
- reorder（click / write）把某条待办挪到指定位置（position 从 1 开始…）
```

30 个行内 id → 5 条模板，`O(行 × 动作)` 变成 `O(动作)`。**业务代码一行都不用改**：
你照旧按「一行一个 `v-tool`」写声明，折叠是框架在**展示层**做的（`packages/agent` 的 `modelActions`）。

| 关键点 | 说明 |
| --- | --- |
| `record` 填什么 | 行数据段里那个 id（`t4`）——**就是**第 6 节 `reorder` 的 `item` 参数认的值，同一个 id 空间 |
| 执行时 | 框架把 `record` 拼回真实 id（`remove@` + `t4`）再走流水线；权限 / 确认 / 审计看到的还是元素级 id |
| 折叠的前提 | 那一行有 `v-record`（`record` 不能靠猜）+ 同类 ≥ 2 条（只有一条时原 id 更短） |
| 说明里的变化 | 「这一条是谁」换成占位符 —— `删除待办「给猫买猫粮」` → `删除待办「{record}」` |
| `record` 填错 | `INVALID_PARAMS` + 可行动错误（列出本轮可用的 id），不会静默点到别处 |

取舍与实现见 `docs/PERCEPTION-01.md` §15；用法进主教程 `docs/GUIDE.md` §3.6。

## API 参考

| API | 说明 |
| --- | --- |
| `createTodos()` | 这一版新增两个方法（其余同 012/017） |
| `todos.moveToIndex(id, index)` | 挪到 0 起的下标；越界夹到两头；动了返回 `true` |
| `todos.moveTo(id, position)` | 同上，但 `position` 从 **1** 开始（人话 / 给模型用） |
| `provideDragSort()` | 列表组件在 `setup` 里调用，创建并提供一份拖拽状态 |
| `useDragSort()` | 行组件取用：`dragId` / `overId` / `start` / `over` / `drop` / `end` |
| `drag.start(event, id)` | 绑在手柄的 `dragstart` 上（手柄需要 `draggable="true"`） |
| `drag.over(event, id)` | 绑在行的 `dragover.prevent` 上（悬停即重排） |
| `drag.drop(event)` / `drag.end()` | 绑在行的 `drop.prevent` 与手柄的 `dragend` 上（清理状态） |
| 行上的 class | 拖动中 `.is-dragging`、落点 `.is-over`（样式自己写） |
| `v-tool` 的 `params` | **框架能力**（这一版新增）：声明参数 → `run` 收到整包参数；三条规则见 `docs/GUIDE.md` §3.5 |
| 动作 `reorder { item, position }` | 列表上的一条动作，`run` 里调 `todos.moveTo(item, position)` |

> 这些都在案例的业务侧（`src/composables/`），不在框架里。等验证完再决定要不要抽成
> `v-sortable` 那种框架能力 —— 抽的时候以这份实现为参考。

## 已知限制

- **触屏不生效**：HTML5 拖放在触屏浏览器上不触发（要触屏得换 pointer events，代价是测试要人肉）。
- **键盘不可用**：拖拽是鼠标手势；真要无障碍，加「上移 / 下移」按钮（但它们会给 agent 带来 `O(行)` 个动作，见介绍里的取舍）。
- **筛选下位置按完整列表算**：拖拽期间你看不到的那些行也在参与排序（行为已钉在测试里）。
- **没有跨列表拖拽**（两个列表面板之间搬）：现在只有一个列表。
- **拖拽不是动作**：它不会出现在「最近操作」里，agent 也做不了这个手势（agent 走的是 `reorder` 那条动作，
  两者最终调同一个 `moveToIndex`）。
- **`reorder` 不会「拖着动画移动」**：它是直接改数据（Vue 自己重渲染），没有拖拽那种手势过程。
- **折叠只覆盖「此刻可见 / 有记录」的行**：模型还不能拿 `record: "SO-1042"` 直接点名一个
  不在可见区的行（要操作它，得先用搜索 / 滚动把它带进可见区）。

## 怎么验的

```bash
pnpm --filter @plingjs/case-018-vue-todo-sort test    # 80 passed（真模型 2 个跳过）
pnpm check && pnpm typecheck && pnpm test             # 全仓
```

- `test/sort.test.ts`（新增，11 条）：`moveToIndex` / `moveTo` 的边界 + 拖拽链
  （顺序真的变了 / 快照顺序跟着变 / 状态类名 / 原地不动 / 连拖两次 / 筛选下拖）；
- `test/page-tools.test.ts` / `test/agent-flow.test.ts`（各 +3 / +2 条）：`reorder` 的声明、
  参数 schema、真的改变顺序、id 不存在时的可行动错误、以及「一句话一次到位」「位置填 99 夹到最后」；
- `test/records.test.ts`、`test/app.test.ts`、`test/page-tools.test.ts`、`test/dock-flow.test.ts`：017 的原有用例**一条没改**（这一版不该动它们）；
- 折叠（+2 条，`test/agent-flow.test.ts`）：6 行 × 5 个行内动作只剩 5 条模板、
  说明里的「哪一条」是 `{record}` 占位符、模型用 `{ record: "t2" }` 指哪一条就真的删掉那一条；
- 真模型：`test/real-model.test.ts`（默认跳过，填了 `.env.local` 再跑）。
