# Todo：变更证据

**一句话**：每一次动作**成功**，回执里都带上「执行前后快照差了什么」——
改了哪一行的哪个字段、新增 / 删除了哪几行、顺序有没有变、几十个行内动作里哪些不可用了。
于是「执行成功但没生效」第一次变成**可判定**的。

前置：`cases/018-vue-todo-sort`（`v-record` 记录 + `params` + 行内动作折叠）。
**本案例增加的是纯框架能力**：业务与拖拽排序案例相同，唯一例外是 `localStorage` 的 key
（`pling:case-018:todos` → `pling:case-019:todos`，免得两个 demo 在同一域名下串数据）。

## 跑起来

```bash
pnpm install
cp .env.example .env.local                          # 想用真模型就填 VITE_AGENT_API_KEY，然后重启 dev server
pnpm --filter @plingjs/case-019-vue-todo-evidence dev    # 打开 /demo/
pnpm --filter @plingjs/case-019-vue-todo-evidence test   # 86 个用例（真模型那 2 个默认跳过）
```

打开页面，右下角浮窗里点一句推荐指令，然后切到**「最近操作」**页签：每一步下面多了一句
`变更：改了 1 条（t4 的 已完成）`。右上角演示控制台的**业务审计日志**里也有同一句
（业务侧自己决定记什么，框架只把数据给它）。

想看「无变化」：先别动筛选，直接点「切回「全部」筛选」——回执里是
`observed: false` + 一句如实说明，而不是一个光秃秃的 `ok`。

## 本案例验证了什么

| 结论 | 对应文件 |
| --- | --- |
| 改了一行 → 说得出是**哪一行的哪个字段** | `test/evidence.test.ts`（`toggle@t4` → `t4 的 已完成`） |
| 删了一行 → 行数据、动作清单、总数**一起**报 | 同上（`remove@t4` → `removed: [t4]`、`total: 6 → 5`、动作少了一批） |
| **顺序也是变更**：字段一个没动，只有位置换了 | 同上（`reorder` → `reordered: true`）—— 只比字段的话，拖拽会被误判成「无变化」 |
| 什么都没变 → 如实说「没观察到变化」，而不是假装成功 | 同上（已在「全部」时点 `filter_all` → `observed: false` + 告警） |
| 模型拿得到这份证据 | `packages/core/src/executor.ts`（`changed` 进成功回执）+ 系统提示第 10 条 |
| 人查得到这份证据 | `packages/agent/src/activity.ts`（「最近操作」的详情） |

教程：本案例 `docs/TUTORIAL.md`；**框架怎么用**看主教程 [`docs/GUIDE.md`](../../docs/GUIDE.md) §12；
设计取舍见 [`docs/PERCEPTION-01.md`](../../docs/PERCEPTION-01.md) §16。

## 为什么不是「再回一句 ok」就够了

| 场景 | 只有 `{ok:true}` 时 | 有 `changed` 时 |
| --- | --- | --- |
| 点了一个当前不可用的按钮（DOM 模拟照样触发 onClick） | 看着像成功 | `observed: false` + 告警 |
| 动作只改了**没暴露**的数据（没写 `v-record` / `useAgentState`） | 看不出来 | 告警里明说「这一页只暴露了 N 条记录 / M 个动作」 |
| 改对了 | 模型只能猜 | 说出改了哪一行哪个字段，模型据此回答用户 |
| 拖拽排序 | 字段没变，像是「什么都没发生」 | `reordered: true` |

代价也要说清：每个动作多取两份快照（执行前后各一次）。大页面 / 高频动作可以用
`createExecutor({ evidence: false })` 或 `createAgentLoop({ evidence: false })` 关掉。

## 能力边界

- **只报告变化，不判断业务成功**：`changed` 说明执行前后观察到什么；成功条件需要动作显式声明
  `expect`，否则框架不会把「执行成功但效果不对」判为失败。
- **异步收敛需单独声明**：网络请求后的 toast、骨架屏或延迟写入，需要 `expect` / `waitFor` 等到真实状态。
- **复合动作另行声明**：多步 UI 操作应封装成流程，而不是由多个独立动作隐式串接。
