# 案例 016 教程 · 记录（让 agent 读得到「行」）

> 前置：015 已跑通「层叠」（弹窗打开时底层动作不可用且原因可读），
> 业务就是 015 的订单后台（`cases/015-vue-order-admin-overlay`）。
> 这一版解决另一个失衡：**agent 能点，但读不到**。

## 介绍

到 015 为止，框架的「感知」基本只有两样：可见性裁剪 + 开发者手写的状态视图。
模型知道页面上有 `remove@order:SO-1001` 可点，却**不知道 SO-1001 的金额是 3200、状态是待审批**。
后果是它只能照着动作清单点名（「删第一条」「审批第三条」），而人说出来的话往往是
**基于数据**的：「把金额最高的那一笔审批掉」「找出待审批里客户是 ACME 的」。

结构上的原因：动作是**元素级**的 —— 42 行列表 = 126 个行内动作 id（42 × 编辑/审批/删除）。
全塞进上下文要撑爆，所以只能截断（`v-if` 可见的那 9 行），模型于是连「有哪些行」都看不全。
裁剪与截断是止痛药，不是解药。

解药是把「行」升级成一等公民（`PERCEPTION-01` §4.2）：

```
records: [{ id: "SO-1001", 客户: "…", 金额: 3200, 状态: "待审批" }, …]
动作：  approve@order:SO-1001（行内动作的 id 里 : 后面那一截就是记录的 id）
```

- token 从 `O(行 × 动作)` 降到 `O(字段)`（而且是**有用**的字段）；
- 模型能基于数据判断，而不是照着清单点；
- 读（字段）与写（行内动作）终于对称。

## 快速上手

```bash
pnpm install
pnpm --filter @pageelf/case-016-vue-order-records dev     # 打开 /demo/
pnpm --filter @pageelf/case-016-vue-order-records test    # 51 个用例
```

业务侧的**全部**改动就是这一行（`src/components/OrderAdmin.vue`）：

```vue
<tr v-for="order in sorted" :key="order.id" :data-order="order.id" v-record="order">
```

打开页面，看右上角控制台的「模型看到的行数据」：42 行、每行带 customer / amount / status。
再点浮窗里的任务「审批金额最高的那一笔订单」——agent 先读记录算出目标（SO-1042），
把它搜出来，再审批；浮窗的「最近操作」页签里能看到这三步。

## 详细功能

### 1. 两种写法：傻瓜式 + 灵活

```vue
<!-- 傻瓜式：id 取 row.id（没有就找 row.key），其余字段整行读进去 -->
<tr v-for="row in rows" :key="row.id" v-record="row">

<!-- 灵活：主键不叫 id、只想暴露几个字段、或者要给模型一句说明 -->
<tr v-record="{ data: row, id: row.code, label: `订单 ${row.code}`,
                fields: { 客户: row.customer, 金额: row.amount } }">
```

判据很简单：**值里有没有 `data` 键**。有就是完整写法，没有就把整个对象当成这一行的数据。
没有主键时**不登记 + 开发期告警**：模型要靠 id 引用这一行，编一个 id 不如没有。

### 2. 为什么不做「自动从 DOM 猜字段」

`PERCEPTION-01` §6 留过一个分叉：record 要不要自动派生。这一版的选择是
**只认显式声明，不做 DOM 兜底**，理由和「未注册不兜底」一脉相承：

- 猜错了**没有报错，只有幻觉** —— 金额被读成「¥3,200.00」、状态行和备注行串在一起，
  模型会拿它当事实用（动作猜错只是失败，数据猜错是回答错）；
- 不该给模型看的字段（内部 id、手机号）会跟着 DOM 一起被读出去；
- 读的成本是「一行 `v-record`」，比写 `v-tool` 还低 —— 没有低到需要兜底。

需要「零改动也能知道有哪些行」的场景，走下一步（S2b）：从行内动作的 **id 形状**里认出行 id
（`remove@order:SO-1001` → 有一行 `SO-1001`），那样只派生出 id，不派生字段。

### 3. 实时读，不是登记那一刻的快照

`v-record="order"` 登记的是**引用**，字段在**每次组装快照时**才读出来。所以：

- 勾选、审批、改备注之后，模型看到的就是新值（`test/records.test.ts` 里有一条用例钉着）；
- 42 行不会因为一次数据变化就重新登记一遍（注册表只在「换了一行」时才动）。

顺带解掉一个 Vue 的坑：`ref` 套在**普通对象**里不会被自动解包（只有顶层才会）。
适配器读字段时会 `unref` 一层，否则喂给模型的会是 `{ __v_isRef: true, … }`。

### 4. 有界序列化 + 条数上限 + 报数

- 每条记录的字段：最多 12 个键、字符串截到 120 字（`RecordLimits.fields`）；
- 整个快照：默认最多 30 条（`maxRecords`），其余只报数；
- 组装出来的那一段：

```
## 这一页的行数据（共 42 条，此处列出 20 条）
行内动作 id 里「:」后面的那一截就是这些行的 id（如 remove@order:SO-1001 对应 SO-1001）。
- SO-1042：customer Hooli；amount 9993；status approved
…
（还有 22 条没有列出：先用搜索 / 筛选缩小范围，或滚动到这个区域）
```

和动作清单同一个信条：**裁剪 + 明说**。模型不知道「还有」，就会以为「就这些」。

### 5. 与区域裁剪同一条链

`v-record` 和 `v-tool` 一样自动继承最近的 `v-scope`。列表滚出视口时，
这一行的**数据**也一起不进上下文（但计入 `recordsTotal`）—— 动作看不见、数据还在，是很别扭的。

## API 参考

| 用法 | 说明 |
| --- | --- |
| `v-record="row"` | 行数据：id 取 `row.id` / `row.key`，其余字段整行读进 |
| `v-record="{ data, id?, label?, fields? }"` | 完整写法：显式主键 / 一句说明 / 只暴露这几个字段 |
| `registry.declareRecord({ id, label?, fields?, scope?, resolveScope? })` | core 层接口（`fields` 也接受函数：实时读） |
| `registry.snapshot().records` / `.recordsTotal` | 快照里的行数据（已裁剪）与总数 |
| `createRegistry({ recordLimits: { maxRecords, fields } })` | 条数 / 字段上限 |
| `renderPageContext(snapshot, { maxRecords, maxRecordChars })` | 上下文里那一段的预算 |

## 已知限制

- **只有显式声明**（见上）：没有 `v-record` 的行不进上下文。
- **字段不做语义校验**：`fields` 里放什么就发什么（有界序列化只管长度与深度）。
- **行内动作还没折叠**（S2b）：126 个 id 仍然在动作清单里，只是被截断 ——
  下一步把它们收敛成「一条模板 + 记录列表」。
- **跨 iframe / shadow DOM**：同 015，不在范围内。
