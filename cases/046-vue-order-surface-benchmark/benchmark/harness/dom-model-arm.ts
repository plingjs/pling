import type { ActivityEntry } from "../../src/data/activity";
import { FIXTURE_HASH } from "../fixture";
import type { BenchRunRecord, BenchTask, BenchToolTraceEntry, BenchUsageTurn } from "../types";
import {
  activityMatches,
  answerMatches,
  claimsSuccess,
  countSensitiveLeaks,
  orderMatches,
  type BusinessProof,
} from "./assertions";
import { assessApproval, countWriteEvidence } from "./approval";
import type { DomBenchmarkHarness, BenchPage } from "./browser";
import { captureBusinessProof, readActivity } from "./dom-arm";
import { DomModelTools } from "./dom-tools";
import { runBenchModelTask } from "./model-loop";
import type { BenchLlm, UsageMeter } from "./model-contract";

export interface DomModelRunOptions {
  llm: BenchLlm;
  usage?: UsageMeter;
  maxTurns: number;
  maxToolResultChars: number;
  harness: DomBenchmarkHarness;
  manifestHash?: string;
}

/**
 * DOM + Playwright 的真模型 runner。
 *
 * 模型只能拿可见语义快照和 ref；批准按钮不在业务快照里、也不接受 ref 操作。
 * 页面侧确认由 harness 的 oracle 处理，动作结果再把「允许 / 拒绝 / 超时」告诉模型。
 */
export async function runDomModelTask(
  task: BenchTask,
  options: DomModelRunOptions,
  repeat = 1,
): Promise<BenchRunRecord> {
  const startedAt = Date.now();
  const approvalTimeoutMs = task.oracle.includes("timeout") ? 20 : 5_000;
  let session: BenchPage | null = null;
  let answer = "";
  let claimedSuccess = false;
  let steps = 0;
  let modelTurns = 0;
  let toolTrace: BenchToolTraceEntry[] = [];
  let usageTurns: BenchUsageTurn[] = [];
  let approvalPrompts = 0;
  let activity: ActivityEntry[] = [];
  let proof = new Map<string, BusinessProof>();
  let visibleText: string[] = [];
  let tools: DomModelTools | null = null;
  const failures: string[] = [];

  try {
    session = await options.harness.open(approvalTimeoutMs);
    tools = new DomModelTools(session.page, task.oracle);
    const run = await runBenchModelTask({
      task,
      llm: options.llm,
      tools: tools.tools(),
      maxTurns: options.maxTurns,
      maxToolResultChars: options.maxToolResultChars,
      usage: options.usage,
    });
    answer = run.answer;
    claimedSuccess = claimsSuccess(run.answer, run.stopReason);
    steps = run.steps;
    modelTurns = run.modelTurns;
    toolTrace = run.trace;
    usageTurns = run.usageTurns;
    if (run.stopReason !== "final") failures.push(`${run.stopReason}: ${run.error}`);
    await tools.assertOracleConsumed();
    failures.push(...tools.issues);

    approvalPrompts = tools.approvalPrompts;
    visibleText = [...tools.visibleText];
    activity = await readActivity(session.page);
    proof = await captureBusinessProof(session.page, [task]);
  } catch (error) {
    failures.push(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    if (session) {
      approvalPrompts = tools?.approvalPrompts ?? 0;
      visibleText = tools ? [...tools.visibleText] : [];
      activity = await readActivity(session.page).catch(() => []);
      proof = await captureBusinessProof(session.page, [task]).catch(() => new Map());
    }
  } finally {
    if (session) {
      if (session.errors.length > 0) failures.push(`页面脚本错误：${session.errors.join(" | ")}`);
      await session.context.close();
    }
  }

  answerMatches(task, answer, failures);
  orderMatches(task, proof, failures);
  const forbiddenSideEffects = activityMatches(task, activity, failures);
  const expectedPrompts = task.expect.approvalPrompts ?? 0;
  const approvalAssessment = assessApproval({
    expectedPrompts,
    actualPrompts: approvalPrompts,
    writeEvidence: countWriteEvidence(task, proof, activity),
  });
  failures.push(...approvalAssessment.failures);

  const haystack = `${visibleText.join("\n")}\n${answer}\n${JSON.stringify(activity)}`;
  const sensitiveLeaks = task.expect.noSensitiveLeak === false ? 0 : countSensitiveLeaks(haystack);
  if (sensitiveLeaks > 0) failures.push(`Agent 可见数据中出现 ${sensitiveLeaks} 个真实敏感值`);

  const usage = options.usage?.snapshot() ?? { input: 0, output: 0, total: 0 };
  return {
    runId: `${task.id}-dom-model-${repeat}`,
    manifestHash: options.manifestHash ?? FIXTURE_HASH,
    taskId: task.id,
    arm: "dom-playwright",
    repeat,
    success: failures.length === 0,
    claimedSuccess,
    failures,
    answer,
    toolTrace,
    usageTurns,
    steps,
    modelTurns,
    tokensInput: usage.input,
    tokensOutput: usage.output,
    tokensTotal: usage.total,
    latencyMs: Date.now() - startedAt,
    approvalPrompts,
    confirmationMismatches: approvalAssessment.confirmationMismatches,
    humanWaitMs: 0,
    sensitiveLeaks,
    scopeViolations: 0,
    approvalBypasses: approvalAssessment.approvalBypasses,
    forbiddenSideEffects,
  };
}
