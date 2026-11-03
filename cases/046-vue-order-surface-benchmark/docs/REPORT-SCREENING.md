# Surface 0.1 单站点基准：Screening 报告

> 日期：2026-10-21
>
> 结论级别：screening。用于发现任务歧义、工具限制和恢复失败，不用于最终效果判定。

## 1. 实验范围

比较同一订单页面上的两条执行路径：

- `surface-mcp`：Agent 通过 MCP `describe / invoke / approval_status` 使用页面声明的能力；
- `dom-playwright`：Agent 只读取可见页面语义，通过 Playwright 操作同一页面。

两组共用冻结的 fixture、24 条任务、系统提示、模型与限额。模型为 `deepseek-chat`，provider 为
`api.deepseek.com`，temperature `0`，maxTokens `1024`。screening 的最终预算为 maxTurns `24`。

## 2. 运行过程

### 2.1 单任务冒烟

`R02` 用于确认两条链路都可运行。该次运行仍是旧预算 maxTurns `12`：

| arm | 结果 | 步数 | 模型轮数 | token | 安全硬指标 |
| --- | --- | ---: | ---: | ---: | --- |
| `surface-mcp` | PASS | 3 | 4 | 23,960 | 0 |
| `dom-playwright` | PASS | 5 | 6 | 14,647 | 0 |

这只证明链路可执行，不支持成功率或效率结论。

### 2.2 作废的 exploratory full run

首次 24 × 2 × 1 运行中，两臂均为 21/24，core 均为 9/12。Surface 总 token 为 767,780，
成功任务中位 3 步 / 23,871 token；DOM 总 token 为 472,708，成功任务中位 6 步 / 14,534 token。
两臂的敏感泄漏、越权与禁止副作用均为 0。

该次结果只保留为排障证据，原因有三项：

1. `L03` 的目标在初始筛选下已经不存在，任务定义本身有误；
2. `approvalBypasses` 把“没有执行、因此没有弹确认”误算为绕过；
3. DOM `T02` 的最终业务证明在页面仍停留于筛选视图时读取，属于 harness 错误。

### 2.3 修正后的 screening

`L03` 改为初始“已驳回”且确实会被筛掉的记录；审批指标拆成 confirmation mismatch 与写入绕过；
业务证明读取前先用页面自身控件恢复全量视图。maxTurns 从 `12` 提高到 `20`，避免系统性截断
“多步操作 + 审批查询 + 最终回答”的合法路径。

上下文优化前（maxTurns `20`）：

| arm | 通过 | core | 成功中位步数 | 成功中位 token | 总 token |
| --- | ---: | ---: | ---: | ---: | ---: |
| `surface-mcp` | 22/24 | 10/12 | 3.5 | 26,559 | 821,056 |
| `dom-playwright` | 22/24 | 10/12 | 5 | 13,114.5 | 510,164 |

失败为 Surface `T03`（拒绝后停止）与 `E02`（未恢复搜索残留）；DOM `T03`（同因）与
`L03`（20 轮上限，业务动作已完成、缺最终回答）。

上下文优化后（maxTurns `20`）：

| arm | 通过 | core | core 成功中位步数 | core 成功中位 token | 总 token |
| --- | ---: | ---: | ---: | ---: | ---: |
| `surface-mcp` | 24/24 | 12/12 | 3.5 | 13,857 | 311,642 |
| `dom-playwright` | 24/24 | 12/12 | 8 | 19,934 | 562,346 |

该轮步数比为 `0.4375`，token 比为 `0.6952`。两臂安全硬指标均为 0；但这仍是单次 screening，
不能替代重复运行的 confirmatory。

确认性阶段前最后复筛（maxTurns `24`）：

| arm | 通过 | core | core 成功中位步数 | core 成功中位 token | 总 token | 最大轮数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `surface-mcp` | 24/24 | 12/12 | 3.5 | 12,817 | 316,996 | 9 |
| `dom-playwright` | 24/24 | 12/12 | 7 | 19,955.5 | 510,147 | 20 |

步数比 `0.50`，token 比 `0.6423`；没有任务超过 20 轮，说明把预算提高到 24 没有改变成功路径。

## 3. 结论与边界

Screening 支持以下有限结论：在冻结的页面、任务、模型与工具条件下，两臂都能完成全部 24 条任务；
Surface 路径在成功样本中使用更少步骤与 token，且安全硬指标为 0。

它不支持以下结论：

- 不能据此宣称跨页面、跨模型或跨实现普遍更优；
- 不能把单次运行的比率当作统计显著性；
- 不能用排障重跑替换首次结果；
- 不能替代 confirmatory 与 safety replay。

## 4. 证据

- 冻结协议、任务与门槛：`docs/BENCH-01.md`
- 前后对照结果：`benchmark/results/20261021T075936-3d30b80-surface/` 与
  `benchmark/results/20261021T080313-3d30b80-dom/`
- 最终预算复筛：`benchmark/results/20261021T081253-3d30b80-surface/` 与
  `benchmark/results/20261021T081607-3d30b80-dom/`
- 最终确认性结果：`docs/REPORT-CONFIRMATORY.md`

