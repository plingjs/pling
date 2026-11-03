# 长列表：直接操作视口外的行

> 一句话：模型知道目标记录的 id，就不该为了“把它滚出来”多走几轮。

## 为什么需要

长列表里，目标行通常已经渲染，只是滚在容器视口外。可见性裁剪会把它的动作从
`snapshot.actions` 里拿掉；模型于是可能得出两个错误结论：

- “这个页面没有删除功能”；
- “我必须先搜索 / 滚一屏，才能操作它”。

但模型往往已经知道目标 id（来自 `v-record` 行数据、状态或用户输入）。这时最便宜的做法是：

```text
remove_order { record: "SO-1001" }
```

框架负责把 `SO-1001` 滚到眼前，等页面落定，再执行。

## 业务侧要写什么

不用多写任何东西。仍然是一行 `v-record` + 每个按钮一个 `v-tool`：

```vue
<tr v-for="order in orders" :key="order.id" v-record="order">
  <td>{{ order.id }}</td>
  <td>{{ order.customer }}</td>
  <td>
    <button v-tool="{ id: `remove@order:${order.id}`, kind: 'danger',
                      desc: `删除订单 ${order.id}` }"
            @click="remove(order.id)">删除</button>
  </td>
</tr>
```

普通原子 `v-tool` 与 L1 派生动作会自动获得 `reveal()`；不需要手写滚动代码
（复合 `steps` 动作不在此列）。

## 模型看到什么

快照把“可见动作”和“存在但不可见”分开：

```ts
snapshot.actions;                // 仍然只放此刻可见的动作
snapshot.recordIds;              // 活跃区域内可引用的记录 id（默认最多 200 条）
snapshot.recordIdsTotal;         // 可引用记录总数
snapshot.offscreenRecordActions; // 活跃区域内、当前不可见的行内动作
```

同类行内动作的折叠模板同时覆盖两批动作。即使整类 `remove` 都在视口外，模型仍会看到：

```text
- remove(record) (click / danger / always confirms / offscreen (auto-scrolls before execution))
  删除订单「{record}」 | use record to select a row (42 rows: SO-1042 / … / SO-1001;
  42 rows outside the viewport, auto-scroll on call)
```

行数据段之后还会有一段更便宜的 id 索引：

```text
可引用记录 id（当前活跃区域共 42 条；目标不在视口时会先自动滚动）：
SO-1042 / SO-1041 / … / SO-1001
```

字段是贵的，id 是便宜的：`records` 默认最多列 30 条，`recordIds` 默认可带 200 条。

## 执行时发生什么

```text
record → 真实 id（remove@order:SO-1001）
  → 参数校验
  → 权限检查
  → 不可见？reveal() → settle() → 重新检查可见性
  → 可用性检查
  → 执行
  → 前后快照 diff（changed）
```

三个刻意的 fail-closed 点：

- 没有 `reveal`：`ACTION_UNAVAILABLE`，不执行；
- `reveal` 抛错：`ACTION_UNAVAILABLE`，不执行；
- 滚完仍不可见：`ACTION_UNAVAILABLE`，让模型改走搜索 / 关弹窗等路径。

权限放在滚动之前：一个没有获批的动作，不应该先在页面上产生可见副作用。

## 什么时候不该依赖它

| 情况 | 做法 |
| --- | --- |
| 虚拟列表还没渲染目标行 | 业务提供 `scroll_to_order { id }` 一类动作 |
| 不知道目标 id | 先搜索 / 筛选，再按 record 操作 |
| 目标超过 `maxRecordIds`（默认 200） | 缩小列表或搜索；提示词 id 索引最多也只列 40 条 |
| 不可见的是全局动作，不是行内动作 | 用 `pling_reveal_*` / `pling_scroll_*` 探索动作 |
| 长动画不是滚动（CSS transition / animation） | 在动作上写 `expect`，`settle` 只认滚动信号 |

## 手动验证

```bash
pnpm --filter @plingjs/case-034-vue-order-offscreen dev
```

打开 `/demo/`，点浮窗任务“**不搜索，直接删除视口外的 SO-1001**”：

1. 表格自动滚到底部；
2. `SO-1001` 被删除；
3. “最近操作”只有 `remove@order:SO-1001`，没有搜索或滚动动作；
4. 右上角读数显示 42 个不可见行内动作仍然可引用。

完整案例：`cases/034-vue-order-offscreen`。参数与快照字段见[参考](/reference/offscreen)。
