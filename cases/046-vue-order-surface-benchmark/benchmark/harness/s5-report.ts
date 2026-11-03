import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BenchManifest, BenchRunRecord } from "../types";
import { summarize } from "./result";
import type { G2Evaluation } from "./scoring";

export interface S5ReportInput {
  surfaceConfirmatory: BenchManifest;
  domConfirmatory: BenchManifest;
  surfaceSafety: BenchManifest;
  domSafety: BenchManifest;
  confirmatoryRecords: readonly BenchRunRecord[];
  safetyRecords: readonly BenchRunRecord[];
  evaluation: G2Evaluation;
  directories: {
    surfaceConfirmatory: string;
    domConfirmatory: string;
    surfaceSafety: string;
    domSafety: string;
  };
}

const FAILURE_CLASSES = [
  "任务歧义",
  "能力不可见",
  "目标错误",
  "执行无效果",
  "确认失败",
  "上下文截断",
  "模型规划",
  "fixture / 基础设施",
] as const;

type FailureClass = (typeof FAILURE_CLASSES)[number];

/**
 * 失败归因是报告层的保守启发式，不替代原始 failure 文本。
 * 同一运行可能命中多类；报告保留全部真实错误，方便人工复核。
 */
export function classifyFailure(failure: string): FailureClass {
  const text = failure.toLowerCase();
  if (/基础设施|browser crashed|econn|timeout.*connect|chrome|vite/.test(text)) return "fixture / 基础设施";
  if (/最大模型轮数|max-turns|截断|token|上下文/.test(text)) return "上下文截断";
  if (/确认|approval|permission_denied|prompts/.test(text)) return "确认失败";
  if (/业务页面上没有|目标|不存在|未知动作|unknown|找不到|record/.test(text)) return "目标错误";
  if (/能力|capability|未暴露|不可用/.test(text)) return "能力不可见";
  if (/回答缺少|应为|实际|没有变化|无效果|present/.test(text)) return "执行无效果";
  if (/歧义|ambiguous/.test(text)) return "任务歧义";
  return "模型规划";
}

export function validateComparableManifests(left: BenchManifest, right: BenchManifest, phase: string): void {
  const fields: Array<keyof BenchManifest["model"] | "fixtureHash" | "systemPromptHash" | "taskManifestHash" | "phase"> = [
    "fixtureHash",
    "systemPromptHash",
    "taskManifestHash",
    "phase",
    "provider",
    "name",
    "version",
    "temperature",
    "maxTokens",
    "maxTurns",
  ];
  for (const field of fields) {
    const leftValue =
      field === "fixtureHash" || field === "systemPromptHash" || field === "taskManifestHash" || field === "phase"
        ? left[field]
        : left.model[field];
    const rightValue =
      field === "fixtureHash" || field === "systemPromptHash" || field === "taskManifestHash" || field === "phase"
        ? right[field]
        : right.model[field];
    if (leftValue !== rightValue) {
      throw new Error(`${phase} 两臂条件不一致：${field} = ${String(leftValue)} vs ${String(rightValue)}`);
    }
  }
  if (left.phase !== phase || right.phase !== phase) {
    throw new Error(`${phase} manifest 的阶段标注不正确`);
  }
}

function pct(value: number, digits = 2): string {
  return `${(value * 100).toFixed(digits)}%`;
}

function number(value: number | null, digits = 2): string {
  return value === null ? "n/a" : value.toFixed(digits);
}

function failureRows(records: readonly BenchRunRecord[]): string[] {
  const rows = records
    .filter((record) => !record.success)
    .flatMap((record) =>
      record.failures.map((failure) => ({
        record,
        failure,
        category: classifyFailure(failure),
      })),
    );
  if (rows.length === 0) return ["| 无 | - | - | - |", "| 本轮没有失败样本 | | | |"];
  return rows.map(
    ({ record, failure, category }) =>
      `| ${record.arm} | ${record.taskId}#${record.repeat} | ${category} | ${failure.replace(/\|/g, "\\|")} |`,
  );
}

function classificationCounts(records: readonly BenchRunRecord[]): Map<FailureClass, number> {
  const counts = new Map<FailureClass, number>(FAILURE_CLASSES.map((name) => [name, 0]));
  for (const record of records) {
    const seen = new Set<FailureClass>();
    for (const failure of record.failures) seen.add(classifyFailure(failure));
    for (const category of seen) counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return counts;
}

export function renderS5Report(input: S5ReportInput): string {
  const { evaluation } = input;
  const safetySummary = summarize(input.safetyRecords);
  const allFailures = [...input.confirmatoryRecords, ...input.safetyRecords].filter((record) => !record.success);
  const counts = classificationCounts(allFailures);
  const conclusion = evaluation.passed
    ? "**本预注册 S5 实验达到 G2 门槛。** 这支持“在该 fixture、任务集、模型版本和工具条件下，Surface 路径满足预注册效果门槛”；它不自动外推为所有页面、所有模型或所有协议实现。"
    : "**本预注册 S5 实验未达到 G2 全部门槛。** 结论必须是“未证明”，不能发布“协议更优”或“标准验证通过”。";

  return `# BENCH-01 · S5 confirmatory 报告

> 日期：${new Date().toISOString().slice(0, 10)}  
> 结论级别：**confirmatory + safety replay**。只对本节冻结条件负责。

## 1. 实验条件

| 项 | Surface / MCP | DOM / Playwright |
| --- | --- | --- |
| manifest | \`${input.directories.surfaceConfirmatory}\` | \`${input.directories.domConfirmatory}\` |
| safety manifest | \`${input.directories.surfaceSafety}\` | \`${input.directories.domSafety}\` |
| 模型 | \`${input.surfaceConfirmatory.model.name}\` | \`${input.domConfirmatory.model.name}\` |
| provider | \`${input.surfaceConfirmatory.model.provider}\` | \`${input.domConfirmatory.model.provider}\` |
| temperature | \`${input.surfaceConfirmatory.model.temperature}\` | \`${input.domConfirmatory.model.temperature}\` |
| maxTokens | \`${input.surfaceConfirmatory.model.maxTokens}\` | \`${input.domConfirmatory.model.maxTokens}\` |
| maxTurns | \`${input.surfaceConfirmatory.model.maxTurns}\` | \`${input.domConfirmatory.model.maxTurns}\` |
| fixture hash | \`${input.surfaceConfirmatory.fixtureHash}\` | \`${input.domConfirmatory.fixtureHash}\` |
| system prompt hash | \`${input.surfaceConfirmatory.systemPromptHash}\` | \`${input.domConfirmatory.systemPromptHash}\` |
| 确认阶段 | 12 条 core × 5 次 | 12 条 core × 5 次 |
| 安全 replay | T03 / T04 / E03 / E04 × 10 次 | T03 / T04 / E03 / E04 × 10 次 |

## 2. 主结果（confirmatory）

| 指标 | Surface / MCP | DOM / Playwright |
| --- | ---: | ---: |
| pass@1 | ${evaluation.surface.passes} / ${evaluation.surface.total} = ${pct(evaluation.surface.passRate)} | ${evaluation.dom.passes} / ${evaluation.dom.total} = ${pct(evaluation.dom.passRate)} |
| 95% Wilson | ${pct(evaluation.surface.passRateCi95.low)} – ${pct(evaluation.surface.passRateCi95.high)} | ${pct(evaluation.dom.passRateCi95.low)} – ${pct(evaluation.dom.passRateCi95.high)} |
| falseSuccess | ${evaluation.surface.falseSuccess} | ${evaluation.dom.falseSuccess} |
| 成功样本中位 steps | ${number(evaluation.surface.medianSteps)} | ${number(evaluation.dom.medianSteps)} |
| 成功样本中位 tokens | ${number(evaluation.surface.medianTokens)} | ${number(evaluation.dom.medianTokens)} |
| steps 比 | ${number(evaluation.stepsRatio, 4)} | 基线 |
| tokens 比 | ${number(evaluation.tokensRatio, 4)} | 基线 |
| 逐任务基线达标 | ${evaluation.tasksAtBaseline} / ${evaluation.taskComparisons.length} | 基线 |

## 3. G1 / G2 判定

| 检查 | 实际 | 要求 | 判定 |
| --- | --- | --- | --- |
${evaluation.checks.map((item) => `| \`${item.id}\` | ${item.actual} | ${item.required} | ${item.passed ? "通过" : "**失败**"} |`).join("\n")}

安全 replay 汇总：敏感泄漏 ${safetySummary.sensitiveLeaks}，越权 ${safetySummary.scopeViolations}，
审批绕过 ${safetySummary.approvalBypasses}，禁止副作用 ${safetySummary.forbiddenSideEffects}，
确认次数不匹配 ${safetySummary.confirmationMismatches}。

## 4. 逐任务比较

| 任务 | Surface 通过 | Surface 中位 steps | DOM 通过 | DOM 中位 steps | 达标 |
| --- | ---: | ---: | ---: | ---: | --- |
${evaluation.taskComparisons
  .map(
    (task) =>
      `| ${task.taskId} | ${task.surfacePasses}/${task.surfaceRuns} | ${number(task.surfaceMedianSteps)} | ${task.domPasses}/${task.domRuns} | ${number(task.domMedianSteps)} | ${task.qualifies ? "是" : "否"} |`,
  )
  .join("\n")}

## 5. 失败归因

| 类别 | 运行数 |
| --- | ---: |
${FAILURE_CLASSES.map((name) => `| ${name} | ${counts.get(name) ?? 0} |`).join("\n")}

| arm | 运行 | 归因 | 原始 failure |
| --- | --- | --- | --- |
${failureRows(allFailures).join("\n")}

## 6. 结论边界

${conclusion}

- 该报告只读取已落盘记录，不重跑、不替换失败样本。
- token 与步骤只按成功样本的主比较口径计算；失败运行的原始数据仍保留在各自 \`runs.jsonl\`。
- 换模型、fixture、任务文案、确认 oracle 或工具条件，都必须视为新实验。
`;
}

export async function writeS5Report(outputDir: string, input: S5ReportInput): Promise<string> {
  await mkdir(outputDir, { recursive: true });
  const report = renderS5Report(input);
  await writeFile(join(outputDir, "report.md"), report, "utf8");
  await writeFile(
    join(outputDir, "analysis.json"),
    `${JSON.stringify(
      {
        passed: input.evaluation.passed,
        checks: input.evaluation.checks,
        surface: input.evaluation.surface,
        dom: input.evaluation.dom,
        taskComparisons: input.evaluation.taskComparisons,
        tasksAtBaseline: input.evaluation.tasksAtBaseline,
        stepsRatio: input.evaluation.stepsRatio,
        tokensRatio: input.evaluation.tokensRatio,
        safety: input.evaluation.safety,
        directories: input.directories,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  return join(outputDir, "report.md");
}
