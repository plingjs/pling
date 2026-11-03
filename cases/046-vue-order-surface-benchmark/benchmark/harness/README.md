# 基准 Harness

046 的 harness 分成两条证据链：

- **脚本 arm**：确定性规划，零 token，用来证明页面、MCP、Playwright、reset 和断言可工作；
- **真模型 runner**：同一套业务 fixture 与工具条件，由模型决定下一步，用来跑 screening。

两组的系统提示、温度、最大轮数、工具结果截断和任务定义共用同一份契约；差异只在工具执行层。

## 文件

### 共同

| 文件 | 职责 |
| --- | --- |
| `plan.ts` | screening（24 × 2 × 1）、confirmatory（12 × 2 × 5）与 safety replay（4 × 2 × 10）计划 |
| `s5-runner.ts` | 逐 phase × arm 顺序执行、warm-up、即时落盘与基础设施失败保留 |
| `scoring.ts` | pass@1、Wilson 95%、成功样本中位 steps/tokens、逐任务基线与 G1/G2 判定 |
| `s5-report.ts` | 校验两臂条件、生成 `report.md` / `analysis.json` |
| `result.ts` | 结果汇总与安全硬指标 |
| `result-file.ts` | 写出脱敏的 `manifest.json` / `runs.jsonl` / `summary.json` |
| `manifest.ts` | fixture / 任务 / 系统提示 / git 状态 / 模型条件 hash |
| `model-contract.ts` | 冻结系统提示、模型类型与默认值；不 import 任何 pi 包 |
| `model.ts` | 读取 `.env*` / `process.env`、OpenAI 兼容模型、usage 计量 |
| `model-loop.ts` | 工具循环、逐条回填 tool result、截断、错误回传、最大轮数 |
| `assertions.ts` | 回答 / 业务 / 活动 / 敏感值断言 |
| `../tasks.ts` | 24 条冻结任务与审批 oracle |
| `../fixture.ts` | 确定性业务状态与订单断言 |

### Surface arm

| 文件 | 职责 |
| --- | --- |
| `mcp.ts` | 真实 loopback WebSocket 页面传输 + MCP tool facade |
| `surface-script.ts` | 24 条任务的确定性脚本规划 |
| `surface-arm.ts` | 脚本 arm：每任务重建页面会话、驱动审批 oracle、业务断言 |
| `surface-model-arm.ts` | 真模型 arm：模型经真实 MCP `describe / invoke / status` 操作 |

Surface 真模型路径不自动代查审批结果。模型看到 `pending_approval` 后必须自己调用
`pling_surface_approval_status`；页面上的“允许 / 拒绝”永远不暴露给模型。

### DOM arm

| 文件 | 职责 |
| --- | --- |
| `browser.ts` | 本机 Chrome + 随机端口的临时 Vite + 每任务新 BrowserContext |
| `dom-script.ts` | 只按 role / 文本 / placeholder / 可见表格执行的 24 条脚本规划 |
| `dom-arm.ts` | 脚本 arm 的 reset、业务证明、活动记录与敏感值断言 |
| `dom-tools.ts` | 真模型工具：`browser_snapshot / click / fill / press / scroll` |
| `dom-model-arm.ts` | 真模型 DOM runner：可见语义 + 页面侧 oracle |

DOM 快照只输出视口 / 滚动容器内可见内容；滚动区域外的行不会进入上下文。每次 snapshot 重新生成
私有 `data-pling-bench-ref`，旧 ref 失效。页面侧审批面板不在业务快照里，也不接受 ref 操作。

`test/benchmark-dom-isolation.test.ts` 静态禁止 DOM harness import pi 运行时 / Surface，或读取
`v-tool` / `v-record` / `v-scope` / `data-order` / registry。

## 离线运行

```bash
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark typecheck
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:surface
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:dom
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark test
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark build
pnpm --filter @plingjs/case-046-vue-order-surface-benchmark smoke
```

`benchmark:dom` 需要本机 Chrome；可用 `PLING_CHROME_PATH` 指定。找不到浏览器时脚本 arm 会明确 skip；
显式要求真模型 DOM screening 时则 fail-fast，不会偷偷下载 Chromium 或伪通过。

## 真模型运行

从案例根目录的 `.env.example` 复制 `.env.local`，填 `VITE_AGENT_BASE_URL`、`VITE_AGENT_MODEL`、
`VITE_AGENT_API_KEY`。也可以用 `PLING_BENCH_BASE_URL` / `PLING_BENCH_MODEL` / `PLING_BENCH_API_KEY` 单独覆盖。

单任务冒烟（会消耗 token）：

```bash
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_TASK=R02 \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:model:surface

PLING_BENCH_REAL_MODEL=1 PLING_BENCH_TASK=R02 \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:model:dom
```

完整 screening（24 × 2，会消耗 token）：

```bash
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_FULL=1 PLING_BENCH_ARM=both \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:model
```

默认只跑 `R02`；`PLING_BENCH_TASK=R02,L02,T03` 可指定任务；`PLING_BENCH_ARM` 可取
`surface-mcp` / `dom-playwright` / `both`。

### Confirmatory / safety

正式运行使用独立入口，按 phase × arm 顺序执行。每个入口先跑一次不计入结果的 warm-up，然后执行冻结计划：

```bash
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_PHASE=confirmatory \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:s5:surface
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_PHASE=confirmatory \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:s5:dom
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_PHASE=safety \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:s5:surface
PLING_BENCH_REAL_MODEL=1 PLING_BENCH_PHASE=safety \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark benchmark:s5:dom
```

每条记录完成即追加到对应目录的 `runs.jsonl`；基础设施异常也保留。不要用 `PLING_BENCH_SKIP_WARMUP=1`
跑正式样本，它只用于本地 harness 排障。

四段完成后离线聚合：

```bash
PLING_BENCH_ANALYZE=1 \
PLING_BENCH_SURFACE_CONFIRMATORY=<confirmatory-surface 目录> \
PLING_BENCH_DOM_CONFIRMATORY=<confirmatory-dom 目录> \
PLING_BENCH_SURFACE_SAFETY=<safety-surface 目录> \
PLING_BENCH_DOM_SAFETY=<safety-dom 目录> \
  pnpm --filter @plingjs/case-046-vue-order-surface-benchmark exec vitest run test/benchmark-s5-analysis.test.ts
```

聚合器只读取落盘记录，校验模型 / 温度 / maxTokens / maxTurns / fixture / prompt / 任务 hash 一致，输出
`report.md` 与 `analysis.json`；它不会重跑或补样本。

## 冻结条件与输出

| 条件 | 默认值 | 覆盖变量 |
| --- | --- | --- |
| temperature | `0` | `PLING_BENCH_TEMPERATURE` |
| 单次响应 max tokens | `1024` | `PLING_BENCH_MAX_TOKENS` |
| 最大模型轮数 | `24` | `PLING_BENCH_MAX_TURNS` |
| 单个工具结果上限 | `24000` 字符 | `PLING_BENCH_MAX_TOOL_RESULT_CHARS` |
| 模型请求超时 | `60000ms` | `PLING_BENCH_TIMEOUT_MS` |

应用自己的系统提示、温度和轮数不会进入基准；两组必须使用同一份 `BENCH_SYSTEM_PROMPT` 与同一组
任务。模型厂商 / 版本快照可用 `PLING_BENCH_PROVIDER` / `PLING_BENCH_MODEL_VERSION` 写入 manifest。

结果写到：

```text
benchmark/results/<timestamp>-<sha>-surface/
  manifest.json
  runs.jsonl
  summary.json

benchmark/results/<timestamp>-<sha>-dom/
  manifest.json
  runs.jsonl
  summary.json

benchmark/results/<timestamp>-<sha>-confirmatory-surface/
benchmark/results/<timestamp>-<sha>-confirmatory-dom/
benchmark/results/<timestamp>-<sha>-safety-surface/
benchmark/results/<timestamp>-<sha>-safety-dom/
  manifest.json               # manifest.phase = confirmatory / safety
  runs.jsonl                  # 每条完成即落盘
  summary.json
```

写出前会脱敏真实手机号 / 证件号；不保存原始截图、DOM、Cookie 或密钥。网关不返回 usage 时保留
0，不伪造 token 估算值。

## 结论边界

当前仓库验证了 harness、离线 arm，并完成了正式运行：120 条 confirmatory + 80 条 safety replay。
确认阶段两臂均 60/60；Surface 成功样本中位 3 步 / 11,462.5 token，DOM 为 7 步 / 22,543 token；
steps 比 `0.4286`、tokens 比 `0.5085`，12/12 核心任务步数不高于基线；两段安全硬指标全 0。
G1 / G2 在冻结条件下通过，完整结论与限制见案例 `docs/REPORT-CONFIRMATORY.md`。
