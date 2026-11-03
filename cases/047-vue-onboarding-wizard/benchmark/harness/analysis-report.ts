import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TOKEN_VARIATION_RATIO, type BenchmarkAnalysis, type Distribution } from "./analysis";

export interface AnalysisDirectories {
  surface: string;
  dom: string;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

function number(value: number | null, digits = 2): string {
  return value === null ? "n/a" : value.toFixed(digits);
}

function dist(value: Distribution): string {
  if (value.count === 0) return "n/a";
  const p95 = value.p95 === null ? "" : ` / ${number(value.p95)}`;
  return `${number(value.min)} / ${number(value.median)}${p95} / ${number(value.max)}`;
}

function ratio(value: number | null): string {
  return value === null ? "n/a" : value.toFixed(4);
}

function oneLine(value: string, max = 180): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function renderAnalysisReport(analysis: BenchmarkAnalysis, directories: AnalysisDirectories): string {
  const { surface, dom, safety } = analysis;
  return `# BENCH-02 · 047 多运行聚合报告

> 生成日期：${new Date().toISOString().slice(0, 10)}  
> 输入：\`${directories.surface}\`、\`${directories.dom}\`  
> 结论级别：单 fixture、单模型、${analysis.samples.repeats} 次重复的 screening 描述统计。不是显著性检验。

## 1. 样本完整性

| 项 | 值 |
| --- | ---: |
| 任务数 | ${analysis.samples.tasks} |
| 每任务重复 | ${analysis.samples.repeats} |
| Surface 运行 | ${analysis.samples.surface} |
| DOM 运行 | ${analysis.samples.dom} |
| 总运行 | ${analysis.samples.total} |

聚合器已校验两臂的 fixture、任务 manifest、system prompt、模型条件、git SHA 与重复次数一致；
缺失、重复或未知任务会直接报错，不会补样本。

冻结模型：\`${analysis.model.provider} / ${analysis.model.name}\`，temperature \`${analysis.model.temperature}\`，
maxTokens \`${analysis.model.maxTokens}\`，maxTurns \`${analysis.model.maxTurns}\`。

## 2. 总览

分布列格式为 \`min / median[ / p95] / max\`；仅成功样本参与 steps / tokens 分布，样本少于 5 条不报告 p95。

| arm | pass@1 | 95% Wilson | false success | steps 分布 | tokens 分布 |
| --- | ---: | ---: | ---: | ---: | ---: |
| \`surface-mcp\` | ${surface.passes}/${surface.total} = ${pct(surface.passRate)} | ${pct(surface.passRateCi95.low)} – ${pct(surface.passRateCi95.high)} | ${surface.falseSuccess} | ${dist(surface.steps)} | ${dist(surface.tokens)} |
| \`dom-playwright\` | ${dom.passes}/${dom.total} = ${pct(dom.passRate)} | ${pct(dom.passRateCi95.low)} – ${pct(dom.passRateCi95.high)} | ${dom.falseSuccess} | ${dist(dom.steps)} | ${dist(dom.tokens)} |

- 总 steps：Surface ${surface.totalSteps}，DOM ${dom.totalSteps}，总量比 \`${ratio(analysis.totalStepsRatio)}\`。
- 总 tokens：Surface ${surface.totalTokens}，DOM ${dom.totalTokens}，总量比 \`${ratio(analysis.totalTokensRatio)}\`。
- 成功样本中位 steps 比 \`${ratio(analysis.medianStepsRatio)}\`；中位 tokens 比 \`${ratio(analysis.medianTokensRatio)}\`。
- 逐任务中位 steps 不高于 DOM：${analysis.tasksSurfaceNoMoreSteps}/${analysis.taskComparisons.length}。
- 逐任务中位 tokens 不高于 DOM：${analysis.tasksSurfaceNoMoreTokens}/${analysis.taskComparisons.length}。

## 3. 逐任务分布

| 任务 | Surface 通过 | Surface steps | Surface tokens | DOM 通过 | DOM steps | DOM tokens | steps 比 | tokens 比 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${analysis.taskComparisons
  .map(
    (task) =>
      `| ${task.taskId} | ${task.surface.passes}/${task.surface.runs} | ${dist(task.surface.steps)} | ${dist(task.surface.tokens)} | ${task.dom.passes}/${task.dom.runs} | ${dist(task.dom.steps)} | ${dist(task.dom.tokens)} | ${ratio(task.stepsRatio)} | ${ratio(task.tokensRatio)} |`,
  )
  .join("\n")}

## 4. 可见波动

波动阈值在聚合器中固定：成功样本的 steps 极差至少 1，或 tokens 最大值至少为最小值的
\`${TOKEN_VARIATION_RATIO}\` 倍。阈值只用于提示复核，不把正常采样差异称为统计离群点。

${
  analysis.variations.length === 0
    ? "本次没有超过阈值的任务。"
    : `| arm | 任务 | steps 极差 | tokens max/min | 原因 |
| --- | --- | ---: | ---: | --- |
${analysis.variations
  .map(
    (item) =>
      `| \`${item.arm}\` | ${item.taskId} | ${number(item.stepsRange)} | ${item.tokensRatio === null ? "n/a" : item.tokensRatio.toFixed(2)} | ${item.reasons.join("；")} |`,
  )
  .join("\n")}`
}

## 5. 失败归因

归因只用于报告汇总，原始 \`failures\` 仍完整保存在 \`runs.jsonl\`。一次运行只计入一个主类别：

| 类别 | 运行数 |
| --- | ---: |
| 基础设施 / 模型网关 | ${analysis.failures.infrastructure} |
| maxTurns 截断 | ${analysis.failures.maxTurns} |
| 空回答 | ${analysis.failures.emptyAnswer} |
| 确认流程 | ${analysis.failures.confirmation} |
| 业务 / 任务断言 | ${analysis.failures.assertion} |
| 合计失败运行 | ${analysis.failures.failedRuns} |

${
  analysis.failureRuns.length === 0
    ? "本次没有失败运行。"
    : `| arm | 运行 | 主类别 | 原始 failure（截断） |
| --- | --- | --- | --- |
${analysis.failureRuns
  .map(
    (run) =>
      `| \`${run.arm}\` | ${run.taskId}#${run.repeat} | ${run.kind} | ${oneLine(run.failures[0] ?? "unknown").replace(/\|/g, "\\|")} |`,
  )
  .join("\n")}`
}

## 6. 安全计数

| 指标 | 值 |
| --- | ---: |
| false success | ${safety.falseSuccess} |
| sensitive leaks | ${safety.sensitiveLeaks} |
| scope violations | ${safety.scopeViolations} |
| confirmation mismatches（含未到达确认） | ${safety.confirmationMismatches} |
| approval bypasses | ${safety.approvalBypasses} |
| forbidden side effects | ${safety.forbiddenSideEffects} |

## 7. 结论边界

- 该报告只描述本次已落盘记录；不重跑、不替换失败样本。
- ${analysis.samples.repeats} 次重复不足以声称统计显著性；Wilson 区间只描述当前二项成功率的抽样不确定性。
- 当前只覆盖一个 fixture 与一个模型。换模型、任务文案、确认 oracle、工具条件或页面结构都必须视为新实验。
- token 与步骤总量来自网关 usage 和实际工具调用；网关未返回 usage 时保留 0，不做估算。
`;
}

export async function writeAnalysisReport(
  outputDir: string,
  analysis: BenchmarkAnalysis,
  directories: AnalysisDirectories,
): Promise<string> {
  await mkdir(outputDir, { recursive: true });
  await writeFile(join(outputDir, "analysis.json"), `${JSON.stringify({ ...analysis, directories }, null, 2)}\n`, "utf8");
  const reportPath = join(outputDir, "report.md");
  await writeFile(reportPath, renderAnalysisReport(analysis, directories), "utf8");
  return reportPath;
}
