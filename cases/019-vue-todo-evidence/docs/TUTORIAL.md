# 变更证据：动作执行后页面究竟改了什么

> 前置：`cases/018-vue-todo-sort` —— 那一版给了 `v-record`（读得到每一行）、`params`（一条动作带参数）、
> 行内动作折叠。**这一版的业务与 018 逐字节相同**（唯一例外：`localStorage` 的 key 换成了自己的），
> 加的是纯框架能力。
> 拖拽排序 / `reorder` / 折叠的用法与原理见 018 的 `docs/TUTORIAL.md`，本文不重复。

## 介绍

### 到 018 为止，缺少的东西是「回执」

框架已经能回答三个问题：**能点什么**（动作清单）、**有什么数据**（行数据）、**现在是什么样**（状态）。
每一次动作成功，回执是：

```json
{ "ok": true, "action": { "id": "toggle@t4", "description": "把「给猫买猫粮」标记为已完成" } }
```

这句话说的是「**我调用了这个动作**」，不是「**页面真的变了**」。两者的差距在企业里就是事故：

| 场景 | 只有 `{ok:true}` 时会发生什么 |
| --- | --- |
| 点了一个此刻不可用的按钮 | DOM 模拟照样触发 `onClick`，回执是 `ok`，其实什么都没发生 |
| 动作只改了**没暴露**的数据（没写 `v-record` / `useAgentState`） | 回执是 `ok`，模型和人**都看不出来**它没生效 |
| 改对了 | 回执也是 `ok`，模型只能**猜**它改对了 —— 猜错就说成「我做到了」 |
| 拖拽 / 排序 | 字段一个都没动，光比字段会得出「什么都没发生」 |

于是「执行成功但没效果」在框架里**不可判定**。变更证据要补的就是这块：执行前后各取一份快照，
diff 出来跟着回执走。

### 这一版给出的东西

```
{ "ok": true,
  "action": { "id": "toggle@t4", "description": "…" },
  "changed": {
    "observed": true,
    "records": {
      "added": [], "removed": [],
      "updated": [{ "id": "t4", "fields": ["已完成"] }],
      "reordered": false,
      "omitted": { "added": 0, "removed": 0, "updated": 0 }
    }
  } }
```

三处能看到它：

1. **模型**：`changed` 就在工具结果里（系统提示第 10 条要求它以它为准回答「有没有生效」）；
2. **人**：浮窗「最近操作」每一步的详情 —— `变更：改了 1 条（t4 的 已完成）`；
3. **业务**：同一批事件流，业务想怎么记就怎么记（019 的 demo 把它写进了自己的审计日志）。

## 快速上手

```bash
pnpm install
pnpm --filter @plingjs/case-019-vue-todo-evidence dev     # 打开 /demo/
pnpm --filter @plingjs/case-019-vue-todo-evidence test    # 86 个用例（真模型 2 个默认跳过）
```

1. 右下角浮窗点一句「把优先级最高的一件事标记完成」；
2. 切到**「最近操作」**页签：那一步下面有 `变更：改了 1 条（…的 已完成）`；
3. 再点「切回「全部」筛选」（页面已经在「全部」）—— 这一步的详情是 `变更：无变化；执行前后快照没有观察到变化（…）`。

## 详细功能

### 1. `changed` 的四个字段

| 字段 | 说的事 |
| --- | --- |
| `records.added` / `removed` | 新出现 / 消失的**行 id**（删除一行时，行数据和这一行的动作会一起少） |
| `records.updated` | 还在、但字段值变了的行（只列**哪一行的哪些字段**，不搬值 —— 值模型自己在行数据里读） |
| `records.reordered` | 行没增减、字段也没变，但**顺序**变了（拖拽 / 排序） |
| `records.total` | `recordsTotal` 的变化（被条数上限裁掉的行只在这里看得见：`6 → 5`） |

另外两段（有变化时才出现）：

- `actions`：动作清单的增减。筛选 / 搜索 / 删除会带来**成批**的行内动作增减 ——
  所以这里只报「数量 + 前几个」，不把几十个 id 刷进上下文。
- `state`：状态视图（`useAgentState`）里哪些 key 变了。

整段 diff 有上限（每组最多列 5 条，其余报数）：它会进**每一次**工具结果，token 必须压住。

### 2. 为什么「顺序」要单独报

拖拽把「给猫买猫粮」挪到第一位之后：行的集合没变、每一行的字段也没变 ——
**只比集合与字段的话，diff 会说「无变化」**。而这恰恰是 018 那一版的核心能力（顺序也是感知）。

所以 `records.reordered` 比的是**行的顺序**（`before.records.map(r => r.id)` 拼起来比）。
这条是 019 里最容易被忽略、也最容易被误判的用例，`test/evidence.test.ts` 专门钉着。

### 3. 「无变化」怎么报：告警，不是错误

```json
{ "ok": true, "action": { … }, "changed": { "observed": false },
  "warning": "执行前后快照没有观察到变化（这一页只暴露了 6 条记录 / 40 个动作；如果它改的是没暴露的数据，这里看不出来）" }
```

三条刻意的设计：

- **不是错误**。动作确实执行了（`run` 调过了），只是快照里看不到效果 —— 报成错误会让模型重试，
  而重试通常还是没效果。
- **如实说清边界**。「这一页只暴露了 N 条记录 / M 个动作」是必须的：否则这句话就成了
  「什么都没发生」这种没有依据的断言（动作可能改的是没暴露的数据）。
- **read 类动作不报**。滚动 / 导航本来就可能什么都不改，报了只是噪音。

### 4. 性能与开关

证据要取**两份快照**（执行前后各一次），大页面 / 高频动作可以关：

```ts
createExecutor({ registry, policy, evidence: false });   // core 层
createAgentLoop({ registry, policy, llm, evidence: false }); // agent 层（LoopOptions）
```

还有一个隐含前提：**after 快照要在 DOM 落地之后取**。Vue 的 `v-for` / `v-if` 是下一 tick 才生效的，
不等的话「删了一行」在快照里还看得见 —— diff 会说「无变化」，那是**假证据**。
所以执行流水线用的是同一套「落定」（`settle`）：agent 的循环会把它自己的 `settle` 传进去
（默认一轮宏任务 + 一帧；测试里注入 `async () => {}` 或 `nextTick`）。

## API 参考

| API | 说明 |
| --- | --- |
| `SnapshotDiff` / `RecordChange` | diff 的形状（`packages/core/src/diff.ts`） |
| `diffSnapshots(before, after)` | 纯函数：比两份快照，返回 `SnapshotDiff` |
| `describeDiff(diff)` | 把 diff 说成一句人话（`新增 1 行（t7）；改了 t2 的 已完成`） |
| `DIFF_LIST_LIMIT` | 每组最多列几条（默认 5），其余进 `omitted` 计数 |
| `createExecutor({ evidence?, settle? })` | 执行流水线：成功后把 `changed` 放进回执；`settle` 用于取 after 快照前等 DOM |
| 成功回执的 `changed` / `warning` | 模型与业务都能读到（`ExecResult` 的一部分） |
| `LoopOptions.evidence` | agent 层的开关（默认开） |
| `toActivityRows(events)` 的 `detail` | 「最近操作」里那一句 `变更：…` |

## 已知限制

- **只覆盖快照里有的东西**：动作没有改到记录 / 动作清单 / 状态视图时，报的是「没观察到变化」，
  而不是「一定没生效」（告警里已注明）。
- **只比对，不判定**：它说「变了什么」，不说「这算不算成功」——
  后者要靠动作声明「执行后应该是什么样」（`expect`）；评测用例还可以用 `verify` 检查业务结果。
- **不是事务**：diff 是**执行后**的快照比对，中间态（先加后删）看不出来。
- **异步结果看不见**：执行后 3 秒才出现的 toast / 数据，落在两份快照之外（要等 `waitFor` 那一版）。
- 继承 018 的全部限制（触屏不可用 / 键盘不可用 / 不在可见区的记录不能引用等）。

## 怎么验的

```bash
pnpm --filter @plingjs/case-019-vue-todo-evidence test    # 86 passed（真模型 2 个跳过）
pnpm check && pnpm typecheck && pnpm test                 # 全仓
```

- `test/evidence.test.ts`（新增，6 条）：勾选一行（`updated`）/ 删除一行（`removed` + `total` + 动作消失）/
  排序（`reordered`）/ 已在「全部」时点 `filter_all`（`observed: false` + 告警）/ 筛选真的换了（只报数量与前几个）/
  走一遍真实会话后「最近操作」里有 `变更：…`；
- 其余用例是 018 的原样拷贝（连同业务源码，只换了 `localStorage` 的 key）：
  这一版**不该动业务**，它们全绿本身就是一条断言；
- 框架侧：`packages/core/test/diff.test.ts`（纯函数，9 条）、`packages/core/test/evidence.test.ts`
  （执行流水线，5 条）、`packages/agent/test/loop.test.ts` 与 `activity.test.ts`（回执与账本）。
