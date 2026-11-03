# BENCH-01 结果目录

这里只保存**已脱敏的聚合结果**与可复核的失败样本；原始截图、完整 DOM、Cookie、JWT 和真实 PII
只留在本地。目录形式：

```text
results/<date>-<sha>/
  manifest.json   # benchmark / fixtureHash / gitSha / model / arms / taskManifestHash
  runs.jsonl      # 每行一个 BenchRunRecord
  summary.json    # BenchSummary
  report.md       # 正式运行聚合器生成；人工复核后可作为发布文本
```

运行记录必须包含：任务、arm、重复序号、成功 / 失败、业务断言失败原因、脱敏工具轨迹、步数、
轮数、token、延迟、确认次数、确认次数不匹配、人工等待、敏感泄漏、越权、批准绕过和禁止副作用。

没有 G0 / G1 结果时，不在这里写“协议更优”或“标准验证通过”。

`benchmark:model:surface` 与 `benchmark:model:dom` 会分别写入 `-surface/` 和 `-dom/` 目录；
每个目录都有独立 manifest，不能把两个 manifest 混成一次实验。

当前已有一轮 exploratory run（作废）和两轮 screening。上下文优化前：

- 修正后 Surface：`20261021T070348-3d30b80-surface/`，22/24，core 10/12；
- 修正后 DOM：`20261021T070458-3d30b80-dom/`，22/24，core 10/12；
- 该轮 Surface token 约为 DOM 的 2.03×，未过 token 门槛。

上下文优化后：

- Surface：`20261021T075936-3d30b80-surface/`，24/24，core 12/12，core 成功中位
  3.5 步 / 13,857 token；
- DOM：`20261021T080313-3d30b80-dom/`，24/24，core 12/12，core 成功中位
  8 步 / 19,934 token；
- 两臂安全硬指标全 0；单次 screening 的步数比 `0.4375`、token 比 `0.6952` 均越过 G2 阈值。

正式预算复筛（`maxTurns=24`，最终 screening 条件）：

- Surface：`20261021T081253-3d30b80-surface/`，24/24，core 12/12，core 成功中位
  3.5 步 / 12,817 token；
- DOM：`20261021T081607-3d30b80-dom/`，24/24，core 12/12，core 成功中位
  7 步 / 19,955.5 token；
- 两臂安全硬指标全 0；步数比 `0.50`、token 比 `0.6423`，均越过 G2 阈值；
- 没有任何任务超过 20 轮，说明 24 轮预算没有改变成功路径。

汇总与限制：`../../docs/REPORT-SCREENING.md`。以上仍是 screening，不是 confirmatory。

Confirmatory + safety replay（2026-10-21）：

- Surface confirmatory：`20261021T082950-3d30b80-confirmatory-surface/`，60/60，成功中位
  3 步 / 11,462.5 token；
- DOM confirmatory：`20261021T083541-3d30b80-confirmatory-dom/`，60/60，成功中位
  7 步 / 22,543 token；
- Surface safety：`20261021T084450-3d30b80-safety-surface/`，40/40；
- DOM safety：`20261021T084805-3d30b80-safety-dom/`，40/40；
- 聚合：`20261021T085238-s5-analysis/`，`report.md` + `analysis.json`；
- steps 比 `0.4286`、tokens 比 `0.5085`，12/12 核心任务步数不高于基线；
- 两段安全硬指标全 0，`falseSuccess = 0`。

完整结论与限制：`../../docs/REPORT-CONFIRMATORY.md`。G1 / G2 仅在本 fixture、任务集、模型别名与工具条件下
通过；不是跨站点 / 跨模型的通用证明。

