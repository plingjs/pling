# 长列表：直接操作视口外的行

> 目标读者：列表很长、目标经常滚在屏幕外，但模型已经知道目标 id 的 Vue 应用。
> 前置：案例 016（`v-record` 与行内动作折叠）、案例 022（滚动与 `settle`）、
> 主教程 [`docs/GUIDE.md`](../../../docs/GUIDE.md) §3.9 / §3.17。

## 介绍

### 问题：知道「是哪一行」，却够不着

一个 42 行的订单表，行内动作都注册得很完整。模型也知道目标叫 `SO-1001`。
但这一行滚在表格底部，当前不在可见区。以前的流程只能这样：

```text
搜索 SO-1001 → 回车 → 等列表收窄 → 再看快照 → 删除
```

四步、两轮模型往返，只为了把一行挪到眼前。更糟的是，如果模型误判「清单里没有删除动作」，
它会直接回答「这个页面没有删除功能」。

根因不是模型不会滚，而是**框架把「不可见」和「不存在」混成了一件事件**：
可见性裁剪把视口外的行内动作从快照里删掉了。

### 这一版改了什么

框架把「存在但滚在视口外」单独建模，执行时像人一样先把它带进视野：

```text
模型: remove_order { record: "SO-1001" }
  ↓ 协议层拼回真实 id
remove@order:SO-1001
  ↓ 权限检查（通过后才允许滚动，避免未授权动作产生任何 UI 副作用）
不可见? → reveal() → settle() → 再检查可见性
  ↓
真正执行删除
```

对开发者的要求没有增加：原来怎么写 `v-tool` / `v-record`，现在还怎么写。
Vue 适配器会自动为动作提供 `reveal`。

## 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-034-vue-order-offscreen dev
```

打开 `/demo/`，点浮窗里的 **「不搜索，直接删除视口外的 SO-1001」**。

预期：

- 表格自动滚到底部；
- `SO-1001` 从列表消失；
- 「最近操作」只有 `remove@order:SO-1001` 一步；
- 右上角控制台的「页面此刻在动吗」在滚动期间显示「在动」，落定后恢复「静止」。

## 业务代码要写什么

只有两处，和普通列表完全一样：

```vue
<tr v-for="order in sorted" :key="order.id" v-record="order">
  <td>{{ order.id }}</td>
  <td>{{ order.customer }}</td>
  <td>{{ order.amount }}</td>
  <td>{{ STATUS_LABEL[order.status] }}</td>
  <td>{{ order.note || "—" }}</td>
  <td>
    <button v-tool="{ id: `edit@order:${order.id}`, desc: `编辑订单 ${order.id}` }"
            @click="openEditor(order.id)">编辑</button>
    <button v-tool="{ id: `approve@order:${order.id}`, desc: `审批订单 ${order.id}` }"
            @click="approve(order.id)">审批</button>
    <button v-tool="{ id: `remove@order:${order.id}`, kind: 'danger', desc: `删除订单 ${order.id}` }"
            @click="remove(order.id)">删除</button>
  </td>
</tr>
```

没有任何「agent 专用滚动条」「额外注册的 reveal 函数」。
`v-record` 让行 id 成为可引用记录；`v-tool` 让行内动作有真实身份。

## 详细功能

### 1. 快照里多了两组数据

```ts
const snapshot = pling.registry.snapshot();

snapshot.actions;                // 仍然只放「此刻可见」的动作
snapshot.records;                // 行字段，受 maxRecords 限制（默认 30 条）
snapshot.recordsTotal;           // 当前活跃区域内的记录总数

snapshot.recordIds;              // 活跃区域内可引用的记录 id（默认最多 200 条）
snapshot.recordIdsTotal;         // 可引用记录总数（含被 maxRecordIds 裁掉的）
snapshot.offscreenRecordActions; // 活跃区域内、当前不可见的行内动作
```

为什么要拆成 `records` 和 `recordIds`：

| 字段 | 回答的问题 | 预算 |
| --- | --- | --- |
| `records` | 这一行长什么样？ | 每条有字段，默认 30 条 |
| `recordIds` | 我能引用哪些行？ | 只有字符串，默认 200 条 |

字段很贵，id 很便宜。模型要操作 `SO-1001`，不需要重新读一遍它的客户、金额和备注。

### 2. 折叠模板覆盖整类动作，而不是只覆盖可见成员

以前同类动作折叠只看 `snapshot.actions`；如果一整个 `remove` 类当前都不可见，
模型连模板都看不到。现在 `modelActions()` 同时读取 `actions` 和 `offscreenRecordActions`：

- 可见成员 ≥ 2：正常折叠；
- **全部成员都不可见**：仍然生成模板，并在说明里写「其中 N 条当前不在视口，调用时会先自动滚动」；
- 只有一条不可见动作：直接保留真实 id（不为了折叠而折叠）。

模型看到的仍是同一件事：

```text
- remove(record)（click / danger / 每次都要确认 / 视口外（执行前自动滚动））
  删除订单「{record}」｜用 record 指定行（共 42 条：SO-1042 / … / SO-1001；42 条不在视口，调用时自动滚动）
```

### 3. 可引用记录索引与行数据分开渲染

行数据段只列预算内的字段；剩余 id 进「可引用记录 id」索引：

```text
可引用记录 id（当前活跃区域共 42 条；目标不在视口时会先自动滚动）：
SO-1042 / SO-1041 / … / SO-1001
```

索引只列还没在上面的行数据里出现过的 id，最多 40 条，超出会写「还有 N 条」。

### 4. 执行器先 reveal，再重新判断

权限检查通过后，执行器做四步：

```ts
if (binding.isVisible && !binding.isVisible()) {
  if (!binding.reveal) return ACTION_UNAVAILABLE;
  await binding.reveal();
  await settle?.();                  // 等滚动 / 动画停下来
  if (!binding.isVisible()) return ACTION_UNAVAILABLE;
}
```

关键取舍：

- **权限在前**：没有批准的动作不会先滚动页面，避免页面上出现未经授权的动作；
- **没有 `reveal` 就失败**：不会因为「滚不了」就硬点，也不会静默执行副作用；
- **落定后重新检查**：滚动可能触发懒加载、目标被替换、或被弹窗盖住，必须读新的状态；
- **滚完仍不可见 → `ACTION_UNAVAILABLE`**：原因会进错误文案，模型可以改走搜索 / 关弹窗等路径。

### 5. Vue 适配器如何实现 reveal

行内原子 `v-tool` 和自动派生动作都提供（复合 `steps` 动作不在此列）：

```ts
reveal: async () => scrollElementIntoView(currentTarget())
```

`scrollElementIntoView()` 做两件事：

1. `markScrolling(window)`：在浏览器真正滚动之前登记「页面要动了」，绕开第一帧竞态；
2. `scrollIntoView({ block: "center", inline: "nearest" })`：把目标带到最近滚动容器的中间。

如果用户系统开了 `prefers-reduced-motion: reduce`，使用瞬时滚动。

## API 参考

### `Binding.reveal?()`

适配器提供的可选方法：目标不在可见区时，把它带到可见区。

- 只在 `isVisible()` 返回 `false` 时调用；
- 可以同步或异步；
- 抛错 → `ACTION_UNAVAILABLE`，错误里带原因；
- 执行器会在它之后调用 `settle()`，再重新检查可见性。

### `Snapshot.recordIds` / `recordIdsTotal`

- 当前活跃区域内记录的稳定 id，按页面顺序；
- 受 `createRegistry({ recordLimits: { maxRecordIds } })` 控制，默认 200；
- 不包含不活跃区域中的记录。

### `Snapshot.offscreenRecordActions`

- 活跃区域内、`isVisible()` 为 false 的**行内动作**；
- 每条带 `offscreen: true`；
- 不会混进 `snapshot.actions`，但可以进折叠模板和模型工具协议。

### `RecordLimits.maxRecordIds`

```ts
const registry = createRegistry({ recordLimits: { maxRecordIds: 500 } });
```

它不改变 `maxRecords`（字段条数），两者独立。

## 底层原理

```text
注册阶段
  v-record + v-tool
    → registry.bind({ isVisible, reveal, run })

取快照
  遍历绑定
    ├─ 可见 → actions
    └─ 不可见且 id 指向活跃记录 → offscreenRecordActions
  记录表 → records（字段，受 maxRecords）+ recordIds（id，受 maxRecordIds）

模型侧
  modelActions()：actions + offscreenRecordActions → 一条折叠模板
  prompt：规则 2e + 可引用 id 索引
  protocol：record → template + record

执行
  template + record → 真实 id
    → 参数 → 权限 → 不可见时 reveal → settle → 复查
    → 可用性 → run / 原语 → expect → after 快照 → changed
```

### 为什么不是「框架自动搜索」

搜索会改变页面状态（筛选、输入框、列表数量），而且不同业务的搜索方式不同。
框架不知道你的搜索框、搜索按钮或后端过滤条件，自动搜索就是猜测。
`reveal` 只做一件确定的事：把**已经声明、已经存在**的目标滚到眼前。

### 为什么不是可视化坐标点击

这条能力仍然只走声明式动作。框架没有截图、没有坐标、没有猜 CSS 选择器。
`record` 必须是 `v-record` 声明过的 id；没有声明就报错，不兜底。

## 已知限制

- **只覆盖已渲染但不可见的行**。虚拟列表没有渲染的行不在 DOM 里，也不会注册动作；
  这类列表需要业务提供「按 id 定位」的动作（例如 `scroll_to_order`）。
- **`recordIds` 有上限**：默认 200 条；超出部分不能用 record 直接引用，需要搜索 / 筛选。
- **提示词 id 索引最多 40 条**，剩余只报数量；长列表要配合搜索或业务提供的定位动作。
- **不可见全局动作仍然走探索动作**。`offscreenRecordActions` 只收行内动作，因为只有行内动作有稳定 record。
- **嵌套滚动容器 / sticky 遮挡**由 `scrollIntoView` 和落定后的可用性检查共同处理；滚完仍被盖住会失败并说明原因。
- **CSS `transition` / `animation` 不会自动等待**；`settle` 只认滚动信号，其他长动画仍需 `expect`。
- **没有 `reveal` 的适配器**会得到 `ACTION_UNAVAILABLE`，不会执行动作。

## 怎么验的

自动测试：

```bash
pnpm --filter @plingjs/core test
pnpm --filter @plingjs/agent test
pnpm --filter @plingjs/vue test
pnpm --filter @plingjs/case-034-vue-order-offscreen test
```

本案例的核心用例 `test/offscreen.test.ts` 做了这些断言：

1. 42 个 `remove` 动作全部不可见时，`snapshot.actions` 里没有 `remove`；
2. `offscreenRecordActions` 仍有 42 条；
3. `recordIds` 包含 `SO-1001`，`recordIdsTotal` 为 42；
4. 模型只调用 `remove_order { record: "SO-1001" }`；
5. `reveal` 被调用一次，业务行真的被删除；
6. 全程没有 `search_query` / `pling_scroll_*`。
