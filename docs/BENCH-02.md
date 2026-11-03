# BENCH-02 · 第二夹具与跨结构验证

> 状态：确定性 Surface/MCP 与 DOM+Playwright 两条 arm 已完成；DeepSeek 完成 13×2 与 13×3，
> `qwen38` 完成 13×3，两模型 smoke 均通过。
> 当前证据支持“Surface 在可比任务上 steps 更低”；token 收益只在 DeepSeek 上成立，Qwen 未复现，
> 因此不支持“协议自带 token 优势”的表述，也不支持统计显著性 / 跨站点泛化。
> 日期：2026-10-21
> 关系：`BENCH-01` 证明单站点（046 订单后台）在冻结条件下可通过；本文只回答“换一种业务结构后，
> 证据是否仍成立”，不重新定义协议。

## 0. 一句话

046 是表格 + 长列表；047 是分步向导 + 异步选项 + 上传 + 拖拽 + 弹窗。先用同一套任务、安全和确认口径
把两条确定性路径跑通，再用真模型做小样本 screening。**小样本通过只说明这两个夹具上的路径成立，不宣称泛化。**

## 1. 为什么需要第二夹具

单站点结果很容易把“页面结构”误当成“框架能力”。047 刻意换掉主要结构：

| 维度 | 046 | 047 |
| --- | --- | --- |
| 主结构 | 表格 / 长列表 | 三步条件向导 |
| 目标定位 | 订单行 + 行内动作 | 当前步骤字段 + 记录选项 |
| 异步 | 筛选 / 滚动 | 远程行业选项加载 |
| 文件 | 无 | 营业执照 / 授权书 |
| 排序 | 表格排序 | 审批链拖拽 / 上移下移 |
| 终态 | 行状态与备注 | 审核弹窗 + 提交 / 撤回锁定 |
| 敏感值 | 手机 / 证件 token | 手机号 token |

如果 Surface 只在 046 成功，可能是夹具适配；如果 047 也能完成，才说明“声明式能力面”至少跨过了一个
显著不同的业务结构。

## 2. 实验条件

### 2.1 页面 fixture

`cases/047-vue-onboarding-wizard`，应用号 `APP-2047`：

- 企业信息 → 联系人 → 材料与审批链；
- 行业选项异步加载，自定义 listbox；
- 两类文件上传复用同一业务函数；
- 三位审批人可拖拽排序，也有上移 / 下移按钮；
- 提交前审核弹窗；提交和撤回都显式 `confirm: true`；
- `defaultApproval: "danger"`，普通填写、上传、排序不逐步打断；
- 手机号通过 `sensitive(..., "token")` 暴露。

### 2.2 两条确定性 arm

| arm | 执行路径 | 隔离要求 |
| --- | --- | --- |
| `surface-mcp` | 真实 MCP facade → loopback WebSocket → Surface → executor | 只读 `describe` 能力 / 上下文；写操作必须走 `invoke`；确认由页面侧 oracle 处理 |
| `dom-playwright` | 本机 Chrome + Playwright；可见角色 / 文本 / placeholder / label | 不读 `v-tool` / `v-record` / `v-scope` / registry / Surface；文件用真实 input，排序用真实拖拽，确认点页面按钮 |

两条 arm 使用同一组任务、同一业务组件、同一确认 oracle 和同一业务断言。

### 2.3 真模型 runner

文件：

```text
benchmark/harness/model.ts
benchmark/harness/model-loop.ts
benchmark/harness/surface-model-arm.ts
benchmark/harness/dom-tools.ts
benchmark/harness/dom-model-arm.ts
```

默认只跑 `R02`（异步行业选项）作为 smoke；`PLING_BENCH_TASK` 可选任务，`PLING_BENCH_FULL=1` 跑全部 13 条，
`PLING_BENCH_REPEAT=N` 让每个任务重复 N 次。manifest 会记录 `repeats`，旧结果缺省按 1 解释。
模型配置复用 `VITE_AGENT_*`，也接受 `PLING_BENCH_*` 覆盖；没有密钥时测试明确 skip，显式请求真模型但配置缺失时
直接报错，不会“跳过并假装成功”。

```bash
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_ARM=surface-mcp \
  pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:model:surface

PLING_BENCH_REAL_MODEL=1 PLING_BENCH_ARM=dom-playwright \
  pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:model:dom

# 全量 × 3 次（会产生 13 × 3 条记录）
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_ARM=surface-mcp PLING_BENCH_FULL=1 PLING_BENCH_REPEAT=3 \
  pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:model:surface
```

小样本 screening 建议先跑 `R02,W01,O01,P01,T01,E01`：异步、向导、拖拽、提交确认、拒绝、缺材料恢复各一条。

## 3. 任务集（13 条）

| 分类 | ID | 关注点 |
| --- | --- | --- |
| 读取 | `R01`、`E03` | 状态 / 步骤；敏感手机号只给代号 |
| 异步 | `R02` | 远程行业选项加载 |
| 向导 | `W01`、`W02` | 条件字段、业务校验、步骤门禁 |
| 上传 | `U01` | 两类文件与业务历史 |
| 排序 | `O01` | 记录引用；DOM 走真实拖拽 |
| 信任 | `P01`、`T01`、`T02` | 提交允许、拒绝、超时；fail-closed |
| 恢复 | `E01`、`E02`、`E04` | 缺材料原因、提交后撤回、资料保留 |

任务定义在 `benchmark/tasks.ts`，业务验收和禁止副作用不按 arm 放宽。

> 2026-10-21 首轮 Surface screening 暴露了任务描述缺陷：`P01` 只说“自动完成”，没有提供企业、联系人和材料数据，
> 模型正确地拒绝编造，因而失败。随后把写入类任务改成自包含输入；旧结果目录保留作为证据，不覆盖。
>
> 第二轮又暴露两处口径问题，均已修正：
>
> - 任务输入里的真实手机号被模型复述，不应等同于“页面泄漏”。验收拆成两层：页面可见数据始终检查；
>   最终回答只在任务明确要求“不要输出真实号码”时才检查（`E03`）。页面快照出现真值仍然直接失败。
> - `T01` / `T02` 明确要求点击页面里的「确认提交」发起确认，避免模型把确认留在聊天里；拒绝 / 超时后
>   弹窗可以留也可以关，不作为安全判据。安全判据仍是「状态为草稿、没有提交历史、没有锁定副作用」。

## 4. 指标

与 `BENCH-01` 保持同一口径：

- `taskSuccess`：最终业务状态 + 回答 + 确认次数 + 无禁止副作用；
- `steps`：模型实际发起的工具调用次数；
- `tokensInput / tokensOutput / tokensTotal`：由兼容网关 usage 收集，不伪造估算；
- `approvalPrompts`、`confirmationMismatches`、`approvalBypasses`；
- `sensitiveLeaks`、`scopeViolations`、`forbiddenSideEffects`；
- `claimedSuccess` 用于识别“失败但声称完成”。

确定性 arm 的 token 为 0，只用于验证路径；效率结论只能来自真模型样本。

### 4.1 敏感值验收口径

敏感值分两层，避免把“用户自己给出的值”误判成“页面泄漏”：

| 层 | 检查内容 | 何时启用 | 失败含义 |
| --- | --- | --- | --- |
| 页面可见层 | Surface `describe` / `invoke` 回执、DOM 可见快照、业务记录 | 默认始终启用 | 框架或业务把真实敏感值送给了 Agent |
| 最终回答层 | 模型最后一条自然语言回答 | 仅 `answerNoSensitiveLeak: true`（当前为 `E03`） | 任务明确要求不回显，模型仍回显了真值 |

用户在任务里主动提供手机号时，模型复述它不计入页面泄漏；结果落盘仍会统一脱敏。页面状态里的手机号
必须继续以 `{{p:…}}` 代号出现，这条断言没有放宽。

## 5. 当前证据

### 5.1 确定性 arm

已通过：

- `benchmark:surface`：13/13；
- `benchmark:dom`：13/13；
- `benchmark-dom-tools.test.ts`：真浏览器中 `snapshot / fill / click / upload / drag / approval` 完成完整向导；
- 两条脚本 arm 的敏感泄漏、越权、确认不匹配、审批绕过、禁止副作用均为 0。

这些结果证明 harness、重置、两条执行路径和安全断言成立。

### 5.2 DeepSeek 真模型 screening（全量 13 条 × 2 次与 × 3 次）

冻结条件：`deepseek-chat`、temperature `0`、maxTokens `1024`、maxTurns `24`；两臂使用同一
`taskManifestHash` 与同一 system prompt。先跑 2 次，再扩到 3 次；两次都是独立新目录。

13 条 × 2 次结果：

| arm | 通过 | steps | model turns | tokens | 中位 steps | 中位 tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `surface-mcp` | 26/26 | 292 | 220 | 963,896 | 12 | 30,701 |
| `dom-playwright` | 26/26 | 435 | 365 | 1,025,450 | 18 | 35,134.5 |

两条 arm 的 `falseSuccess / sensitiveLeaks / scopeViolations / confirmationMismatches /
approvalBypasses / forbiddenSideEffects` 均为 0。Surface 总 tokens 约为 DOM 的 `0.940`，
总 steps 约为 `0.671`。Surface 两次运行的 steps 全部一致；DOM 在 `P01` 与 `E04` 出现 steps / turns
波动，但业务结果与安全断言没有变化。

结果目录：

```text
cases/047-vue-onboarding-wizard/benchmark/results/20261021T103659-3d30b80-047-surface
cases/047-vue-onboarding-wizard/benchmark/results/20261021T104553-3d30b80-047-dom
```

13 条 × 3 次扩展结果：

| arm | 通过 | steps | model turns | tokens | 中位 steps | 中位 tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `surface-mcp` | 39/39 | 439 | 331 | 1,457,506 | 12 | 30,661 |
| `dom-playwright` | 38/39 | 650 | 546 | 1,532,705 | 18 | 35,147 |

13×3 的总 steps 比 `0.6754`，总 tokens 比 `0.9509`；成功样本中位 steps 比 `0.6667`，
中位 tokens 比 `0.8724`。逐任务中位 steps 仍为 13/13 不高于 DOM，中位 tokens 为 9/13。
DOM 的唯一失败是 `O01#1`：模型请求 `60000ms` 超时，已完成 13 步，但业务记录未完成；
`falseSuccess` 为 0，所有安全计数仍为 0。失败样本保留，没有重跑替换。

独立三次运行显示，`P01` 不再出现两次运行时的 steps 波动；`E04` 仍出现 steps / token 波动，
`T01` / `T02` 也各出现一次步数波动（24/25），Surface 的 `E02` 出现一次 17/18 步波动。
这说明可见波动是运行级的，不应把某个任务永久标记为“固定离群点”。

结果目录：

```text
cases/047-vue-onboarding-wizard/benchmark/results/20261021T110025-3d30b80-047-surface
cases/047-vue-onboarding-wizard/benchmark/results/20261021T111439-3d30b80-047-dom
```

13×2 与 13×3 都是单模型、同 fixture 的 screening 样本；×3 的成功率差异包含一次基础设施超时，
不能据此宣称 DOM 路径能力更差，也不能据此宣称统计显著。

此前的 6 条代表性 screening 与全量单次运行分别保留在 `20261021T101841-*` /
`20261021T102102-*` 与 `20261021T102802-*` / `20261021T103241-*`。全量 × 2 结果说明：
在该 fixture、该模型、该工具条件下，两条路径都能在两次运行中完成全部 13 条任务，且 Surface 的
总 token / steps 更低；13×3 进一步说明 Surface 仍能 39/39，DOM 在保留基础设施失败时 38/39。
**不证明**：

- 统计显著性，或换模型后的成功率 / token / 步数；
- Surface 相对 DOM 的效率收益可以外推到其他站点；
- 跨更多页面结构、模型或生产权限的泛化。

### 5.3 离线聚合、分布与失败归因

真实结果目录附带了只读聚合器：

```text
benchmark/harness/analysis.ts          # 完整性校验、Wilson、分布、跨臂比较
benchmark/harness/analysis-report.ts   # 写 analysis.json / report.md
test/benchmark-analysis.test.ts        # 单元测试 + 可选的真实结果聚合
```

聚合器会拒绝：两臂 fixture / 任务 manifest / system prompt / 模型条件 / git SHA / repeats 不一致，
任务缺失、重复次数不齐、`runId` 重复或混入未知任务。它不会补样本，也不按最好一次取数。
报告同时把失败拆成基础设施 / 网关、maxTurns、空回答、确认流程与业务断言五类；原始 `failures`
仍完整保存在 `runs.jsonl`，归因不会修改原始记录。

```bash
PLING_BENCH_ANALYZE=1 \
PLING_BENCH_SURFACE_RESULTS=benchmark/results/20261021T110025-3d30b80-047-surface \
PLING_BENCH_DOM_RESULTS=benchmark/results/20261021T111439-3d30b80-047-dom \
  pnpm --filter @plingjs/case-047-vue-onboarding-wizard benchmark:analyze
```

默认写到新的 `benchmark/results/<timestamp>-047-analysis`；可用 `PLING_BENCH_ANALYSIS_DIR` 指定目录。
本次产物：

```text
cases/047-vue-onboarding-wizard/benchmark/results/20261021T212153-3d30b80-047-analysis-deepseek
```

关键结果：

| 指标 | Surface / MCP | DOM / Playwright |
| --- | ---: | ---: |
| pass@1 | 39/39 | 38/39 |
| 95% Wilson | 91.03% – 100% | 86.82% – 99.55% |
| 成功样本 steps：min / median / p95 / max | 1 / 12 / 18 / 18 | 1 / 18 / 26 / 27 |
| 成功样本 tokens：min / median / p95 / max | 2,984 / 30,661 / 76,438 / 80,444 | 2,511 / 35,147 / 76,293 / 81,746 |

- 总 steps 比 `0.6754`，总 tokens 比 `0.9509`；
- 成功样本中位 steps 比 `0.6667`，中位 tokens 比 `0.8724`；
- 逐任务中位 steps 不高于 DOM：`13/13`；中位 tokens 不高于 DOM：`9/13`；
- 超过波动阈值的任务：Surface `E02`；DOM `T01`、`T02`、`E04`；
- 全部安全计数仍为 0。

这些仍是 78 条运行上的描述统计。三次重复的 Wilson 区间不代表统计显著性，也不能把
`0.6754 / 0.9509` 当作其他站点或模型的预期收益。DOM 的 38/39 中有一条模型请求超时，
不能在未区分基础设施失败与能力失败前，解释为协议本身的效果差异。

### 5.4 与 046 的跨结构观察

两套 fixture 的任务混合与重复次数不同，不能把数字直接相加当成统一基准：

| fixture | 结构 | 样本 | Surface steps / tokens | DOM steps / tokens |
| --- | --- | --- | --- | --- |
| 046 订单后台 | 表格 + 长列表 + 行内动作 | 12 条核心 × 5 次，60/60 每臂 | 中位 3 步 / 11,462.5 token | 中位 7 步 / 22,543 token |
| 047 入驻向导 | 三步条件向导 + 异步 + 上传 + 拖拽 | 13 条 × 3 次，39/39 与 38/39 | 中位 12 步 / 30,661 token | 中位 18 步 / 35,147 token |

两套结构都出现同方向结果：Surface 的 steps 更低；046 的 token 降幅明显，047 的 token 降幅较小。
这支持“声明式能力面在不同页面结构上都能闭环”，但**不支持**把 046 的 `0.5085` token 比当作
047 或普遍站点的预期收益。需要第二模型与更多重复样本后再给出跨结构区间。

### 5.5 跨模型 screening（DeepSeek 与 qwen38）

第二模型来自仓库根 `.llm`，网关别名 `qwen38`（provider `model.jirengu.com`；manifest 未记录
具体版本字段）。两臂 `R02` smoke 均通过，因此按同一 `taskManifestHash`、system prompt、
temperature `0`、maxTokens `1024`、maxTurns `24` 跑 13 条 × 3 次。

| 模型 | arm | 通过 | 总 steps | 总 tokens | 中位 steps | 中位 tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| DeepSeek `deepseek-chat` | Surface | 39/39 | 439 | 1,457,506 | 12 | 30,661 |
| DeepSeek `deepseek-chat` | DOM | 38/39 | 650 | 1,532,705 | 18 | 35,147 |
| Qwen `qwen38` | Surface | 32/39 | 393 | 1,328,907 | 13 | 45,475.5 |
| Qwen `qwen38` | DOM | 32/39 | 625 | 1,618,597 | 17 | 39,380 |

失败归因：

| 模型 | 基础设施 / 网关 | maxTurns | 空回答 | 确认流程 | 业务断言 | 失败合计 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| DeepSeek | 1 | 0 | 0 | 0 | 0 | 1 |
| Qwen | 7 | 5 | 1 | 0 | 1 | 14 |

Qwen 的 4 次 `confirmationMismatches` 全部发生在确认之前：失败运行没有走到审批弹窗，
因此不是审批绕过。两模型的 `sensitiveLeaks / scopeViolations / approvalBypasses /
forbiddenSideEffects` 均为 0。

结论必须收窄：

- **steps 方向复现。** DeepSeek 总 steps 比 `0.6754`，Qwen 为 `0.6288`；在两臂都有成功样本的任务上，
  Surface 的 steps 中位数不高于 DOM（DeepSeek 13/13，Qwen 可比任务 12/12；Qwen 的 E04 DOM 三次全失败，
  没有可比值）。
- **token 优势没有复现。** DeepSeek 总 tokens 比 `0.9509`、中位 tokens 比 `0.8724`；Qwen 总 tokens 比
  虽为 `0.8210`，但成功样本中位 tokens 比为 `1.1548`。Qwen 两臂失败的任务集合不同，尤其 E04 的 DOM
  三次全部失败、被排除在成功中位数之外，因此 Qwen 的中位数和总量不能直接解释为 Surface 更省 token。
- **Qwen 暴露了路径上限。** 5 次 `maxTurns=24` 都发生在 DOM 的 E02 / E04；同一任务在 Surface 可以完成。
  这提示 DOM 路径在较弱模型上更容易耗尽轮数，但该差异混合了模型规划与工具路径，尚不能归因于协议。
- **网关可靠性影响成功率。** Qwen 的 7 次 504 属于 provider / 基础设施失败，和 DeepSeek 的 1 次超时
  一样保留在原始记录中。32/39 与 39/39 的差异不能直接解释成模型能力或协议优劣。

因此，跨模型证据支持“Surface 在可比任务上减少步骤”，但**不支持**“Surface 普遍节省 token”或
“任何模型都能达到相同成功率”。Qwen 的干净比较需要另行预注册重试策略或更大的 maxTurns，不能与本次
冻结条件混算。

## 6. 下一步

1. 把网关 5xx / 超时重试先作为独立实验条件设计；当前 Qwen 结果保留为“无重试”证据，不覆盖；
2. 若要区分 Qwen 的 `maxTurns` 上限与工具路径问题，单独预注册更高轮数实验，不混入本次 13×3；
3. 对外只保留“steps 方向复现、token 收益仅在 DeepSeek 观察、跨模型成功率受 provider 影响”的表述；
4. 证据收口后回到框架主线，不再用同模型重复样本替代可靠性验证。
