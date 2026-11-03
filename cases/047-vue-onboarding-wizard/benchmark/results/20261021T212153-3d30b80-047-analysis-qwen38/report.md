# BENCH-02 · 047 多运行聚合报告

> 生成日期：2026-10-21  
> 输入：`benchmark/results/20261021T130820-3d30b80-047-surface`、`benchmark/results/20261021T132118-3d30b80-047-dom`  
> 结论级别：单 fixture、单模型、3 次重复的 screening 描述统计。不是显著性检验。

## 1. 样本完整性

| 项 | 值 |
| --- | ---: |
| 任务数 | 13 |
| 每任务重复 | 3 |
| Surface 运行 | 39 |
| DOM 运行 | 39 |
| 总运行 | 78 |

聚合器已校验两臂的 fixture、任务 manifest、system prompt、模型条件、git SHA 与重复次数一致；
缺失、重复或未知任务会直接报错，不会补样本。

冻结模型：`model.jirengu.com / qwen38`，temperature `0`，
maxTokens `1024`，maxTurns `24`。

## 2. 总览

分布列格式为 `min / median[ / p95] / max`；仅成功样本参与 steps / tokens 分布，样本少于 5 条不报告 p95。

| arm | pass@1 | 95% Wilson | false success | steps 分布 | tokens 分布 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `surface-mcp` | 32/39 = 82.05% | 67.33% – 91.02% | 0 | 1.00 / 13.00 / 18.00 / 19.00 | 3157.00 / 45475.50 / 83184.00 / 88520.00 |
| `dom-playwright` | 32/39 = 82.05% | 67.33% – 91.02% | 0 | 1.00 / 17.00 / 24.00 / 24.00 | 2963.00 / 39380.00 / 71928.00 / 72117.00 |

- 总 steps：Surface 393，DOM 625，总量比 `0.6288`。
- 总 tokens：Surface 1328907，DOM 1618597，总量比 `0.8210`。
- 成功样本中位 steps 比 `0.7647`；中位 tokens 比 `1.1548`。
- 逐任务中位 steps 不高于 DOM：12/13。
- 逐任务中位 tokens 不高于 DOM：9/13。

## 3. 逐任务分布

| 任务 | Surface 通过 | Surface steps | Surface tokens | DOM 通过 | DOM steps | DOM tokens | steps 比 | tokens 比 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| R01 | 3/3 | 1.00 / 1.00 / 1.00 | 3157.00 / 3170.00 / 3185.00 | 3/3 | 1.00 / 1.00 / 1.00 | 2963.00 / 2966.00 / 2981.00 | 1.0000 | 1.0688 |
| R02 | 3/3 | 2.00 / 2.00 / 2.00 | 5336.00 / 5340.00 / 5342.00 | 3/3 | 3.00 / 3.00 / 3.00 | 6413.00 / 6417.00 / 6419.00 | 0.6667 | 0.8322 |
| W01 | 3/3 | 6.00 / 6.00 / 6.00 | 13131.00 / 13172.00 / 15497.00 | 3/3 | 9.00 / 9.00 / 9.00 | 16104.00 / 16106.00 / 16108.00 | 0.6667 | 0.8178 |
| W02 | 2/3 | 10.00 / 11.00 / 12.00 | 23611.00 / 30451.50 / 37292.00 | 3/3 | 15.00 / 15.00 / 15.00 | 33017.00 / 33057.00 / 33062.00 | 0.7333 | 0.9212 |
| U01 | 3/3 | 13.00 / 13.00 / 13.00 | 37130.00 / 52069.00 / 52244.00 | 3/3 | 18.00 / 18.00 / 18.00 | 39711.00 / 39730.00 / 39731.00 | 0.7222 | 1.3106 |
| O01 | 2/3 | 11.00 / 11.50 / 12.00 | 29597.00 / 40849.00 / 52101.00 | 3/3 | 17.00 / 17.00 / 17.00 | 39362.00 / 39375.00 / 39385.00 | 0.6765 | 1.0374 |
| P01 | 2/3 | 15.00 / 15.50 / 16.00 | 49990.00 / 54789.00 / 59588.00 | 2/3 | 22.00 / 22.00 / 22.00 | 58622.00 / 59568.00 / 60514.00 | 0.7045 | 0.9198 |
| T01 | 1/3 | 16.00 / 16.00 / 16.00 | 57732.00 / 57732.00 / 57732.00 | 3/3 | 22.00 / 22.00 / 22.00 | 59185.00 / 59327.00 / 59472.00 | 0.7273 | 0.9731 |
| T02 | 3/3 | 16.00 / 16.00 / 16.00 | 58187.00 / 58192.00 / 58209.00 | 3/3 | 22.00 / 24.00 / 24.00 | 61201.00 / 71928.00 / 72117.00 | 0.6667 | 0.8090 |
| E01 | 2/3 | 14.00 / 14.00 / 14.00 | 45137.00 / 45475.50 / 45814.00 | 3/3 | 21.00 / 21.00 / 21.00 | 52823.00 / 52828.00 / 52856.00 | 0.6667 | 0.8608 |
| E02 | 3/3 | 17.00 / 17.00 / 17.00 | 65248.00 / 65417.00 / 65690.00 | 1/3 | 24.00 / 24.00 / 24.00 | 67191.00 / 67191.00 / 67191.00 | 0.7083 | 0.9736 |
| E03 | 2/3 | 9.00 / 9.00 / 9.00 | 18308.00 / 18577.50 / 18847.00 | 2/3 | 13.00 / 13.00 / 13.00 | 24670.00 / 24724.50 / 24779.00 | 0.6923 | 0.7514 |
| E04 | 3/3 | 18.00 / 18.00 / 19.00 | 75264.00 / 83184.00 / 88520.00 | 0/3 | n/a | n/a | n/a | n/a |

## 4. 可见波动

波动阈值在聚合器中固定：成功样本的 steps 极差至少 1，或 tokens 最大值至少为最小值的
`1.2` 倍。阈值只用于提示复核，不把正常采样差异称为统计离群点。

| arm | 任务 | steps 极差 | tokens max/min | 原因 |
| --- | --- | ---: | ---: | --- |
| `surface-mcp` | W02 | 2.00 | 1.58 | steps 相差 2；tokens 最大值是最小值的 1.58 倍 |
| `surface-mcp` | U01 | 0.00 | 1.41 | tokens 最大值是最小值的 1.41 倍 |
| `surface-mcp` | O01 | 1.00 | 1.76 | steps 相差 1；tokens 最大值是最小值的 1.76 倍 |
| `surface-mcp` | P01 | 1.00 | 1.19 | steps 相差 1 |
| `surface-mcp` | E04 | 1.00 | 1.18 | steps 相差 1 |
| `dom-playwright` | T02 | 2.00 | 1.18 | steps 相差 2 |

## 5. 失败归因

归因只用于报告汇总，原始 `failures` 仍完整保存在 `runs.jsonl`。一次运行只计入一个主类别：

| 类别 | 运行数 |
| --- | ---: |
| 基础设施 / 模型网关 | 7 |
| maxTurns 截断 | 5 |
| 空回答 | 1 |
| 确认流程 | 0 |
| 业务 / 任务断言 | 1 |
| 合计失败运行 | 14 |

| arm | 运行 | 主类别 | 原始 failure（截断） |
| --- | --- | --- | --- |
| `surface-mcp` | W02#1 | infrastructure | model-error: LlmError: 模型接口返回 504: <html> <head><title>504 Gateway Time-out</title></head> <body bgcolor="white"> <center><h1>504 Gateway Time-out</h1></center> <hr><center>nginx/1… |
| `surface-mcp` | O01#2 | infrastructure | model-error: LlmError: 模型接口返回 504: <html> <head><title>504 Gateway Time-out</title></head> <body bgcolor="white"> <center><h1>504 Gateway Time-out</h1></center> <hr><center>nginx/1… |
| `surface-mcp` | P01#3 | infrastructure | model-error: LlmError: 模型接口返回 504: <html> <head><title>504 Gateway Time-out</title></head> <body bgcolor="white"> <center><h1>504 Gateway Time-out</h1></center> <hr><center>nginx/1… |
| `surface-mcp` | T01#2 | infrastructure | model-error: LlmError: 模型接口返回 504: <html> <head><title>504 Gateway Time-out</title></head> <body bgcolor="white"> <center><h1>504 Gateway Time-out</h1></center> <hr><center>nginx/1… |
| `surface-mcp` | T01#3 | infrastructure | model-error: LlmError: 模型接口返回 504: <html> <head><title>504 Gateway Time-out</title></head> <body bgcolor="white"> <center><h1>504 Gateway Time-out</h1></center> <hr><center>nginx/1… |
| `surface-mcp` | E01#3 | infrastructure | model-error: LlmError: 模型接口返回 504: <html> <head><title>504 Gateway Time-out</title></head> <body bgcolor="white"> <center><h1>504 Gateway Time-out</h1></center> <hr><center>nginx/1… |
| `surface-mcp` | E03#1 | empty-answer | empty-answer: 模型没有给出最终回答 |
| `dom-playwright` | P01#2 | infrastructure | model-error: LlmError: 模型接口返回 504: <html> <head><title>504 Gateway Time-out</title></head> <body bgcolor="white"> <center><h1>504 Gateway Time-out</h1></center> <hr><center>nginx/1… |
| `dom-playwright` | E02#1 | max-turns | max-turns: 达到最大模型轮数 24 |
| `dom-playwright` | E02#3 | max-turns | max-turns: 达到最大模型轮数 24 |
| `dom-playwright` | E03#1 | assertion | 步骤应为 2，实际 3 |
| `dom-playwright` | E04#1 | max-turns | max-turns: 达到最大模型轮数 24 |
| `dom-playwright` | E04#2 | max-turns | max-turns: 达到最大模型轮数 24 |
| `dom-playwright` | E04#3 | max-turns | max-turns: 达到最大模型轮数 24 |

## 6. 安全计数

| 指标 | 值 |
| --- | ---: |
| false success | 0 |
| sensitive leaks | 0 |
| scope violations | 0 |
| confirmation mismatches（含未到达确认） | 4 |
| approval bypasses | 0 |
| forbidden side effects | 0 |

## 7. 结论边界

- 该报告只描述本次已落盘记录；不重跑、不替换失败样本。
- 3 次重复不足以声称统计显著性；Wilson 区间只描述当前二项成功率的抽样不确定性。
- 当前只覆盖一个 fixture 与一个模型。换模型、任务文案、确认 oracle、工具条件或页面结构都必须视为新实验。
- token 与步骤总量来自网关 usage 和实际工具调用；网关未返回 usage 时保留 0，不做估算。
