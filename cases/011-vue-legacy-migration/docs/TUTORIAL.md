# 案例 011 教程 · 迁移演练（存量 Vue 项目接入 pageelf，到底要动多少）

> 前置：001–010 已经证明「声明式能力层」能跑通，也证明了状态暴露的取舍。
> 这一版不再加能力，只回答一个交付时必然被问到的问题：
> **我们已经有一个 Vue 项目了，为了接 pageelf，要改多少东西？**

## 介绍

前面十个案例都是「新写的页面」。可真要落地，对面永远是**存量项目**：
状态在 Pinia / Vuex 里、组件是自研组件库、几十个页面各写各的。
这时候「加上 `v-tool` 就好了」是句空话 —— 得有人拿出数字。

本案例的做法是**造一个真实感的存量项目，然后真的迁移一遍**，用一把可复跑的尺子量出：

```
legacy/   迁移前的完整项目（13 个业务源码文件，Pinia + 自研组件库，零 pageelf 依赖）
src/      = legacy + pageelf 声明（迁移后）
demo/     演练台：左栏跑 src，右栏是 agent 入口
scripts/measure-migration.mjs   尺子：逐文件行级 diff，把成本算出来
```

结论先放这儿（`node scripts/measure-migration.mjs` 可复现）：

- **13 个业务文件里只动了 2 个**，其余 11 个（含全部 store、组件库、数据层）逐字节没变；
- 迁移就是 **7 处声明**（其中只有 1 处需要动脑）+ 入口 1 处状态暴露；
- 被改动的两个文件，紧凑写法下各是「一行一个声明」。

## 快速上手

```bash
pnpm install

# 量一把（这是本案例的主角）
node cases/011-vue-legacy-migration/scripts/measure-migration.mjs

# 跑测试：迁移前后行为一致 + agent 能驱动迁移后的页面
pnpm --filter @pageelf/case-011-vue-legacy-migration test      # 14 个用例

# 起服务，左右对照着看
pnpm --filter @pageelf/case-011-vue-legacy-migration dev
#   http://localhost:5173/demo/         迁移后（左栏业务 + 右栏 agent）
#   http://localhost:5173/demo/legacy.html   迁移前（同一个页面，没有 agent）
```

两张页面**长得一模一样、点起来一模一样** —— 这就是第一条底线。

## 详细功能

### 1. 存量项目长什么样

`legacy/` 刻意照着「一个中型 Vue 项目」写，包含三类典型结构：

| 位置 | 内容 | 为什么这么设计 |
| --- | --- | --- |
| `stores/orderStore.ts` | 列表 + 筛选 + 搜索 + 排序 + 行内操作，全在一个 Pinia store 里 | 存量项目最普遍的样子：状态不在组件里 |
| `stores/activityStore.ts` | 「最近操作」日志 | 第二个 store，用来验证「多 store 一起暴露」 |
| `components/ui/*.vue` | 自研组件库：`PEButton` / `PEIconButton` / `PEInput` / `PESelect` | 都**没有** `defineOptions({ name })`（真实组件库大多如此），且内部结构各有脾气 |
| `components/*.vue` | `PageHeader` / `OrderStats` / `OrderToolbar` / `OrderTable` / `ActivityLog` / `OrderWorkspace` | 页面由多个小组件拼成，不是一个大文件 |
| `data/orders.ts` | 42 条确定性订单数据 | 让测试能钉住具体数字 |

四个 UI 组件各代表一种「DOM 模拟到底点哪儿」的情况：

| 组件 | 根元素 | 点它会发生什么 |
| --- | --- | --- |
| `PEButton` / `PEIconButton` | 原生 `<button>` | 直接生效（fidelity = high，原生） |
| `PEInput` | `<label>` 包着 `<input>` | 指令落在 `<label>` 上；框架自动往下找内层唯一的 `<input>`（fidelity = auto） |
| `PESelect` | `<div>` + trigger 按钮 + 展开的按钮列表 | **没有原生 `<select>`**，且「展开 → 选一项」是两步 —— 框架无法自动完成 |

### 2. 迁移只做两件事

**第一件：在可交互元素上贴声明。** 改动落在两个页面组件里（`OrderToolbar.vue` / `OrderTable.vue`），
连 `import` 都不用加 —— `v-tool` / `v-scope` 是 `app.use(pageelf.plugin)` 注册的全局指令。

```vue
<!-- OrderToolbar.vue：4 处声明 -->
<PEInput v-model="query" v-tool="[
  { id: 'search_query', action: 'fill', desc: '输入要搜索的订单号或客户关键词' },
  { id: 'search_enter', action: 'press', key: 'Enter', desc: '按回车执行搜索' },
]" @enter="order.submitSearch()" />

<PEButton variant="primary" v-tool="{ id: 'search_submit', desc: '执行搜索（提交输入的关键词）' }" @click="order.submitSearch()">搜索</PEButton>

<PESelect :model-value="status" :options="STATUS_OPTIONS"
  v-tool="{ id: 'set_status', action: 'select', desc: '按状态筛选订单（all/pending/approved/rejected）',
           run: (value) => order.setStatus(String(value ?? '')) }"
  @update:model-value="order.setStatus" />

<PEButton v-tool="{ id: 'toggle_sort', desc: '切换按金额排序（升序 ↔ 降序）' }" @click="order.toggleSort()">
  {{ ascending ? "金额 ↑ 升序" : "金额 ↓ 降序" }}
</PEButton>
```

```vue
<!-- OrderTable.vue：3 处声明（1 个区域 + 2 个行内动作模板） -->
<div class="table-wrap" v-scope="{ id: 'orders', label: '订单列表' }">
  ...
  <PEIconButton title="审批" v-tool="{ id: `approve@order:${row.id}`, desc: `审批通过订单 ${row.id}` }" @click="approve(row.id)">✓</PEIconButton>
  <PEIconButton danger title="删除" v-tool="{ id: `remove@order:${row.id}`, kind: 'danger', desc: `删除订单 ${row.id}` }" @click="remove(row.id)">✕</PEIconButton>
```

**第二件：在入口处把 store 的视图交给 agent。** 业务组件一行都不用改（`demo/expose.ts`）：

```ts
export function exposeOrderState(): void {
  const order = useOrderStore();
  useAgentState(
    "list",
    () => ({ status: order.status, query: order.appliedQuery, order: order.ascending ? "金额升序" : "金额降序",
             shown: order.shown, total: order.total }),
    { description: "订单列表当前的筛选 / 搜索 / 排序，以及筛剩几条、共几条" },
  );
}
```

在入口调一次即可（`demo/main.ts`）：

```ts
app.use(createPinia());
app.use(pageelf.plugin);
app.runWithContext(exposeOrderState);   // ← 迁移第 2 步，全部就这一行
app.mount("#app");
```

### 3. 量化：一把可以复跑的尺子

`scripts/measure-migration.mjs` 逐文件做行级 diff（自己实现的 LCS，零依赖），
然后把结果分成**三个桶** —— 这一点很重要，混在一起算就会得出吓人的假数字：

| 桶 | 内容 | 算不算「迁移成本」 |
| --- | --- | --- |
| ① 业务改造 | `legacy/**` → `src/**` | **算**。这是改既有代码的代价 |
| ② 入口改动 | `legacy/main.ts` → `demo/main.ts` | 算，但只有几行 |
| ③ 新增文件 | `demo/**`（演练台、agent 入口、状态暴露模块） | **不算**。这是新增能力，不是改造 |

实际输出（本案例跑出来就是这个数）：

```
① 业务代码改造（legacy/ → src/）
   文件：13 个，其中被改动 2 个（15%）
     · legacy/components/OrderTable.vue   +23 / -3（净代码 16，注释 7，声明点 +3）
     · legacy/components/OrderToolbar.vue +41 / -4（净代码 30，注释 11，声明点 +4）
   11 个文件一个字没动（含全部 store / 组件库 / 数据层）
   合计：+64 行 / -7 行　净代码行 46　新增声明点 7

② 入口改动（legacy/main.ts → demo/main.ts）
   +14 / -2 行　净代码 8

③ 新增文件（不是改造，是新能力）
     · demo/App.vue / demo/expose.ts / demo/index.html / demo/legacy.html
```

**怎么读这组数字**：上面把属性展开成多行、还写了注释（为了讲清楚），所以行数看着有几十行；
真正该记的是 **7 处声明 / 2 个文件 / 11 个文件零改动**。
同一处声明写成紧凑单行，就是一行：

```vue
<PEButton v-tool="{ id: 'toggle_sort', desc: '切换按金额排序' }" @click="order.toggleSort()">
```

脚本把「注释行 / 空行 / 净代码行」分开数（用带状态的注释识别，`<!-- … -->` 中间行不会被算成代码），
就是为了让你能自己判断哪些行是**必要的**、哪些只是**讲给人听的**。

### 4. 七处声明，逐个说清

| # | 落在哪 | 声明 | 需要额外配合吗 |
| --- | --- | --- | --- |
| 1 | `<PEInput>` | `search_query`（`fill`） | 不需要 —— 框架自己找到内层 `<input>`（auto） |
| 2 | `<PEInput>` | `search_enter`（`press`，Enter） | 不需要。它和 #1 合成「聚焦 → 输入 → 回车」的真实序列 |
| 3 | 搜索 `<PEButton>` | `search_submit` | 不需要 —— 根元素就是原生按钮 |
| 4 | `<PESelect>` | `set_status`（`select`） | **需要 `run`**。见下 |
| 5 | 排序 `<PEButton>` | `toggle_sort` | 不需要 |
| 6 | 列表容器 | `v-scope`（区域） | 不需要。但会带来两个效果：自动生成探索动作 + **只暴露此刻可见的行** |
| 7 | 行内按钮 ×2 | `approve@order:<id>` / `remove@order:<id>`（`danger`） | 不需要。id 带行号，42 行不会变成 42 个同名动作 |

**唯一需要动脑的是 #4**，原因有两条，都是框架有意为之的边界：

1. `PESelect` 是自研下拉，**没有原生 `<select>`** 可以定位（原生 `<select>` 改不了样式，真实设计系统都这么干）；
2. 就算定位到了 trigger 按钮，`select` 语义要的是「选某一项」，而这是**两步**（展开 → 点击选项），
   框架的动作模型是「一次声明 = 一次操作」，不会替模型点两步。

所以这里写一行 `run` 注入到 store —— 这也是 005 就记录在案的**组件语义缺口**，不是新问题。
判断标准很好记：**命令式能一步说清的动作贴声明就好；命令式说不清的多步交互，用 `run` 兜。**

顺带两个「想清楚比写代码更重要」的地方：

- **删除是 `danger`**：确认闸门下永远只批本次，不会因为点过一次「始终允许」就一路放行
  （框架的 `policy` 刻意不接受 danger 的 `always`，`test/agent-flow.test.ts` 钉住了这一点）；
- **状态要挑，不要倒**：只交 `status / query / order / shown / total` 五个标量，
  42 行明细一条都不进上下文（取舍见 `docs/STATE-01.md`）。

### 5. 行为不变，怎么证明

迁移最容易出的事故是「顺手改坏了业务」。`test/parity.test.ts` 的做法是：
拿**同一套 DOM 操作**（点排序 → 输入 + 回车 → 选状态下拉 → 审批某行 → 删除某行）
分别驱动 `legacy/` 和 `src/`，然后 `expect(after).toEqual(before)`。

```ts
const before = await drive(legacy);
const after = await drive(migrated);
expect(after).toEqual(before);
```

再加三条：

- 数字钉死（42 行、排序后首行 SO-1001、搜索后 1 行、筛待审批 14 行、删除后 41 行），防止「两边一起错」；
- 迁移后**注册期零告警** —— 有告警就意味着某个声明没落到能执行的目标上；
- 组件库的 DOM 完全一致 —— 迁移没有为了接入去改组件库。

`test/migration-cost.test.ts` 则把上面那组量化数字也钉成断言（13 / 2 / 11 / 7）。
数字一旦涨上去，CI 会先叫 —— 要么框架变啰嗦了，要么演练偷偷加了没必要的改造。

### 6. 状态住在哪里，就改哪里

这是实战里最常被问到的一句。三种情况，代价完全不同：

| 状态住在哪 | 改哪儿 | 改动量 |
| --- | --- | --- |
| Pinia / Vuex store（本案例） | 入口文件里 `app.runWithContext(…)` 一次 | **业务组件 0 行**，入口约 10 行 |
| 某个组件的 `ref` / `reactive` | 那个组件的 `setup()` 里加一行 | 1 import + 1 次 `useAgentState` |
| 深层子组件的私有状态 | 先把它提升到能暴露的地方，再照上面做 | 看现状（这一步是业务重构，不是接框架） |

第二种写法（组件级）长这样，用法一致，只是作用域跟着组件生命周期走：

```ts
useAgentState("filters", () => ({ q: query.value, status: status.value }), { description: "…" });
```

### 7. 迁移后，agent 到底能干什么

右栏那排按钮就是「一句话 → 多步操作 → 业务真的变了」：

```
把订单按金额从低到高排序   → toggle_sort          → 首行变成 SO-1001
搜索订单 SO-1005          → fill + press Enter   → 列表只剩 1 行
只看待审批的订单           → set_status(pending)  → 14 行
删除订单 SO-1042          → remove@order:SO-1042 → 总数 42 → 41，业务审计留痕
审批通过订单 SO-1001       → approve@order:SO-1001
当前列表是什么状态？        → 0 个动作，直接读 <page_data> 作答
```

真机（headless Chrome）实测的一个细节值得一看：42 行的 DOM 里，**只暴露了 8 行的行内动作**；
把列表容器滚下去，暴露的那批会换掉。这就是 `v-scope` + 几何可见性在真浏览器里的效果 ——
列表再长，进上下文的动作数量也是常数级。

## API 参考

### 页面侧（`@pageelf/vue`）

| API | 说明 |
| --- | --- |
| `createPageelf(options?)` | 建实例；`app.use(pageelf.plugin)` 注册 `v-tool` / `v-scope` 并提供注入 |
| `v-tool="ToolOptions \| ToolOptions[]"` | 把元素登记成动作。字段：`id` / `desc` / `kind` / `action` / `key` / `scope` / `fidelity` / `target` / `autoTarget` / `run` |
| `v-scope="{ id, label }"` | 声明一个区域：子元素继承作用域、自动生成探索动作、按可见性裁剪 |
| `useAgentState(key, read, options?)` | 登记一组只读状态；`read` 可以是函数、`ref`、`reactive` |
| `app.runWithContext(fn)` | 应用级暴露的入口（store 型状态走这条路，业务组件零改动） |

`action` 取值与默认推断：

| `action` | 原语 | 默认从哪推断 |
| --- | --- | --- |
| `fill` | `type` | `<input>` / `<textarea>` |
| `select` | `select` | `<select>` |
| `press` | `press` | 需显式声明（配 `key`，默认 Enter） |
| `click` | `click` | 其余元素 |

### 量化脚本（`scripts/measure-migration.mjs`）

```bash
node scripts/measure-migration.mjs          # 人看的报告
node scripts/measure-migration.mjs --json   # 机器读的（测试用这个）
```

```ts
import { measureMigration } from "./scripts/measure-migration.mjs";

const result = measureMigration();          // 默认以案例根目录为基准
result.business        // 桶①：totalFiles / changedFiles / changed[] / unchanged[] / codeAdded / declarationsAdded
result.entry           // 桶②：入口文件 diff
result.newFiles        // 桶③：新增文件（不是改造）
result.wiringDeclarations  // 接线代码里的声明点数量
```

## 已知限制

- **只覆盖 Vue 3 + Pinia**。Vue 2 / Vuex 没实测；不过 Vuex 的 store 同样活在组件树之外，
  应用级暴露那条路（`app.runWithContext`）应当一样成立。
- **组件语义缺口仍在**：自研下拉 / `<el-select>` 这类「先展开再选」的多步交互必须写 `run`。
  `auto` 只解决「点哪儿」，不解决「点几步」。
- **深层私有状态要先提升**。框架没法、也不该穿透组件去读私有状态 —— 那是业务重构。
- **行数不是好口径**。注释、格式、多行展开都会影响行数，所以报告里同时给「声明点」和「净代码行」，
  并且把「新增文件」单独分桶。要横向比较项目时，请对齐口径。
- **没统计「理解成本」**。7 处声明里只有 1 处需要判断（`run` 那处），但「判断」这件事没法用行数量化；
  本案例只在第 4 节里逐个说清。
- **`demo/App.vue` 是演练台，不是模板代码**。真实项目里 agent 入口通常落在独立的侧边栏 / 助手面板里，
  业务页面不需要知道它存在。
