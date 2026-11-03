# Todo：拖拽排序与行内动作折叠

**一句话**：业务多了「一个拖拽手柄 + 一个 `moveToIndex`」，换来的是 ——
**拖完之后模型看到的顺序就是新的**（因为 017 已经把记录排成了页面顺序），
而 agent 把同一个 `moveToIndex` 包成一条 `reorder`，就能和人共用同一套排序。

前置：`cases/017-vue-todo-records`（`v-record`：模型读得到每一行）。
本案例同时验证「顺序」「带参数的动作（`params`）」与行内动作折叠。

## 跑起来

```bash
pnpm install
cp .env.example .env.local                          # 想用真模型就填 VITE_AGENT_API_KEY，然后重启 dev server
pnpm --filter @plingjs/case-018-vue-todo-sort dev       # 打开 /demo/
pnpm --filter @plingjs/case-018-vue-todo-sort test      # 80 个用例（真模型那 2 个默认跳过）
```

打开页面：每行最左边有一个 `⠿` 手柄 —— 按住它拖到别的位置。然后看**右上角控制台的
「模型看到的行数据」**：那 6 条记录的顺序跟着变了（不需要再告诉模型「顺序变了」）。
浮窗（右下角）还是老样子：对话 / 最近操作两个页签。

## 本案例验证了什么

| 结论 | 对应文件 |
| --- | --- |
| 顺序只写一遍：拖拽、上移/下移按钮、agent 的排序动作，**都调同一个 `moveToIndex`** | `src/composables/todos.ts`（`moveToIndex` / `moveTo`） |
| 拖拽是**手势**，不是动作：浏览器负责命中测试（`dragover` 的目标就是「拖到了哪一行」），业务侧只做「活体重排」 | `src/composables/drag-sort.ts` |
| 顺序变了，模型**不需要被通知**：记录按 DOM 位置排（017 的地基），拖完快照自己就是新顺序 | `test/sort.test.ts` 里那条「模型看到的顺序也是新的」 |
| 拖拽与筛选互不干扰：筛选下也能拖，位置按完整列表算，一条都不丢 | 同上（「已知限制」那条用例把行为钉住了） |
| 「一条动作管多行」优于「每行一个动作」：`reorder { item, position }` 只有 `O(1)` 个 id，一句「挪到第 N 位」一轮就能到位 | `src/components/TodoList.vue` 的 `v-tool`（`reorder`）+ `test/page-tools.test.ts` |
| 位置类参数要**照抄**而不是**数出来**：行数据每行带序号，模型填 `position` 才稳 | `packages/agent/src/prompt.ts`（`renderRecords`）+ `test/agent-flow.test.ts` |
| 同类行内动作折成**一条带 `record` 参数的模板**：30 个行内 id → 5 条，`O(行 × 动作)` → `O(动作)`，业务零改动 | `packages/agent/src/prompt.ts`（`modelActions`）/ `protocol.ts`（`buildProtocol`）/ `loop.ts` + `test/agent-flow.test.ts` |

教程：本案例 `docs/TUTORIAL.md`；框架用法见主教程 [`docs/GUIDE.md`](../../docs/GUIDE.md)；
`v-record` 本身见 `cases/017-vue-todo-records`。

## 让 agent 自己排序：带参数的动作 `reorder`

业务侧再多了**一条** `v-tool`（挂在列表上，不是每行一个）：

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

于是三条入口调的是**同一行代码**：拖拽（人）、上移/下移按钮、agent 的一条 `reorder`。
框架那边为此加了「带参数的动作」：`params` 进 JSON Schema，缺必填 / 超 `enum` / 类型能救就救
（`"3"` → `3`），校验排在**权限决策之前**（少参数不会先弹一次确认）。用法见
[`docs/GUIDE.md`](../../docs/GUIDE.md) §3.5；设计取舍见 [`docs/PERCEPTION-01.md`](../../docs/PERCEPTION-01.md) §14。

**位置从哪来**：行数据现在**带序号**（`- 1. t1：…`），模型照抄序号就行，不用数破折号有几个。

## 行内动作折叠

到 `reorder` 为止，动作清单还是**元素级**的：6 行待办 = 30 个行内 id（整页 40 个），
42 行订单就是 126 个，只能靠可见性截断。行内折叠把同类动作（≥ 2 条、且那一行有 `v-record`）
在清单里折成**一条模板**，模型填 `record` 指哪一行：

```
- remove(record)（click / danger / 每次都要确认）删除待办「{record}」（不可逆）｜用 record 指定行（共 6 条：t1 / … / t6）
```

- 执行时框架把 `record` 拼回真实 id（`remove@t4`）再走流水线 —— 权限 / 确认 / 审计看到的还是元素级 id；
- 模板里的 `record` 和 `reorder` 的 `item` 认的是**同一个 id 空间**（行数据里的 id）；
- **业务代码零改动**：你照旧「一行一个 `v-tool`」，折叠发生在展示层。
  用法见 [`docs/GUIDE.md`](../../docs/GUIDE.md) §3.6，取舍见 [`docs/PERCEPTION-01.md`](../../docs/PERCEPTION-01.md) §15。

当前边界：模型若要点名「此刻不在可见区」的行，需要先用搜索或滚动把它带入活动区域。横向的多步编排属于复合动作，另行说明。
