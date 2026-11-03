# Surface 0.1 单站点基准

`046` 用来回答一个具体问题：在**同一页面、同一模型、同一组业务任务、同一组允许操作**下，
让外部 Agent 通过页面能力契约（Surface）操作，是否真的比 DOM + Playwright 更可靠、更省步数？

本案例包含确定性 fixture、24 条冻结任务、运行计划、结果格式、两个脚本 arm、
同一模型契约下的真模型 runner，以及 confirmatory / safety replay 的独立执行与离线聚合。
Surface arm 通过真实 loopback WebSocket + MCP tool facade 执行任务；DOM arm 用本机 Chrome +
Playwright 只按 role / 文本 / placeholder / 可见表格执行同一组任务。两边每任务都重建页面会话，
并由确定性审批 oracle 驱动确认。

确认性运行按预注册顺序执行 Surface confirmatory → DOM confirmatory → Surface safety → DOM safety：
确认阶段两臂均 60/60，安全 replay 两臂均 40/40；Surface 成功样本中位 3 步 / 11,462.5 token，
DOM 为 7 步 / 22,543 token；12/12 核心任务步数不高于基线；敏感泄漏、越权、审批绕过、禁止副作用与
确认次数不匹配全部为 0。G1 / G2 在该冻结条件下通过，完整边界见 `docs/REPORT-CONFIRMATORY.md`。

设计与验收门槛见 `docs/BENCH-01.md`；本案例的实现范围与用法见 `docs/TUTORIAL.md`。

## 组成

- 固定 42 条订单：`SO-1001`–`SO-1042`，待审批 / 已通过 / 已驳回各 14 条；
- 搜索、状态筛选、金额排序、行内编辑、审批、删除、打电话、导出与超长列表；
- 三档确认落在真实业务动作上：`none` / `ask` / `ask-always`；
- 24 条冻结任务，覆盖读取、搜索、多步、长列表、信任分层、恢复与安全；
- 12 条确认阶段核心任务、6 条人工体验子集；
- screening（24 × 2 × 1）与 confirmatory（12 × 2 × 5）计划；
- 结果类型、安全指标与聚合骨架；
- 每任务 reset、MCP 驱动、审批 oracle、业务与安全断言；
- DOM arm：本机 Chrome、独立 Vite、每任务新 context、页面侧确认闸门与静态隔离守卫；
- 真模型 harness：统一模型循环、冻结系统提示、usage 采集、manifest、脱敏结果文件、
  Surface MCP runner 与 DOM Playwright runner；
- 正式运行 runner：每个 `phase × arm` 顺序执行、warm-up、即时落盘、基础设施失败保留；
- 离线聚合：Wilson 95%、成功样本中位 steps/tokens、逐任务基线、G1/G2 判定与报告生成；
- 正式结果：120 条 confirmatory + 80 条 safety replay，两段合计 200 条，无失败样本；
- 从 042 继承的 loopback WebSocket + stdio MCP 演示链路，用于协议联调。

## 快速运行

```bash
pnpm install
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark dev
```

打开 `http://localhost:5203/demo/`。页面里的悬浮入口使用脚本模型，不联网也能演示多步操作。

验证当前基准 harness（不消耗模型 token；真模型正式运行入口默认 skip）：

```bash
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark typecheck
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:surface
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:dom
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark test
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark build
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark smoke
pnpm check
```

`benchmark:surface` / `benchmark:dom` 会各跑完 24 条任务；`smoke` 只验证协议闭环，不能替代真模型 screening 与正式运行。
DOM arm 使用本机 Chrome（`PLING_CHROME_PATH` 可覆盖）；没有 Chrome 时明确 skip，不下载替代浏览器。

真模型 runner 默认跳过。准备一份 `cases/046-vue-order-surface-benchmark/.env.local`（从
`.env.example` 复制并填模型地址 / 名称 / 密钥）后，可先跑单任务冒烟：

```bash
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_TASK=R02 \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:model:surface

PLING_BENCH_REAL_MODEL=1 PLING_BENCH_TASK=R02 \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:model:dom
```

完整 screening 是 24 × 2，会消耗真实 token：

```bash
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_FULL=1 PLING_BENCH_ARM=both \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:model
```

显式设置 `PLING_BENCH_REAL_MODEL=1` 但缺少模型配置或浏览器时，runner 会直接失败，不会伪装成“跳过即成功”。

确认性运行与 safety replay 的逐段命令、离线聚合命令见
`benchmark/harness/README.md` 的「Confirmatory / safety」一节；完整结果见
`docs/REPORT-CONFIRMATORY.md`。

## 结构

```text
benchmark/
  fixture.ts            确定性订单统计与业务证明
  tasks.ts              24 条冻结任务与审批 oracle
  harness/plan.ts       screening / confirmatory 运行计划
  harness/result.ts     结果聚合与安全指标
  harness/mcp.ts        真实 loopback WebSocket + MCP tool facade
  harness/surface-arm.ts  reset、oracle、业务断言与 BenchRunRecord
  harness/browser.ts     本机 Chrome + 独立 Vite + 每任务新 context
  harness/dom-script.ts  24 条任务的可见语义规划
  harness/dom-arm.ts     DOM arm 的 reset、断言与 BenchRunRecord
  harness/assertions.ts  两个 arm 共用的回答 / 业务 / 活动断言
  harness/model-contract.ts  两组共用的冻结提示、模型类型与默认值
  harness/model.ts       模型配置、OpenAI 兼容客户端、usage 计量
  harness/model-loop.ts  两组共用的工具调用循环与结果截断
  harness/manifest.ts    fixture / 任务 / 提示 / git 状态版本清单
  harness/surface-model-arm.ts  Surface MCP 真模型 runner
  harness/dom-tools.ts   DOM 可见语义工具（snapshot / click / fill / press / scroll）
  harness/dom-model-arm.ts      DOM 真模型 runner
  harness/s5-runner.ts          phase × arm 顺序执行、warm-up 与即时落盘
  harness/scoring.ts            Wilson、中位数、逐任务基线与 G1/G2 判定
  harness/s5-report.ts          两臂条件校验与报告生成
  harness/result-file.ts manifest / runs.jsonl / summary.json 脱敏写出
  results/              脱敏结果目录；含 screening、四段正式结果与聚合报告
demo/                   页面、脚本模型、MCP 桥与人工确认面板
src/                    订单业务（零框架实现）
test/                   fixture、任务清单、三档确认、MCP 与业务回归
```

## 基准边界

页面夹具在 `demo/surface/install.ts` 中刻意开放**全部已声明能力**，让两个 arm 看到同一组允许操作；
生产接入仍应使用 allowlist。基准不绕过页面确认：效率运行由确定性 oracle 按任务决定，
另有 6 条人工体验任务单独观察确认是否可理解。

当前**没有**：

- 跨站点、跨行业、跨模型的泛化结论；
- 不可变模型快照（本次使用 `deepseek-chat` 别名，provider 未提供版本号）；
- 生产级身份、委托凭证、后端审批或审计。

G2 的通过只覆盖本案例冻结的 fixture、任务、模型别名与工具条件。0.1 规范的公开发布需要多 fixture、
多模型评审；不能把单站点结果直接外推成行业标准。
