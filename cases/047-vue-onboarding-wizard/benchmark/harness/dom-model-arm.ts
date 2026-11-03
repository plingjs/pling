import { FIXTURE_HASH } from "../fixture";
import type { BenchRunRecord, BenchTask, BenchToolTraceEntry, BenchUsageTurn } from "../types";
import type { HistoryEntry } from "../../src/data/history";
import {
  answerMatches,
  assessSensitiveLeaks,
  businessMatches,
  claimsSuccess,
  type BusinessProof,
} from "./assertions";
import { assessApproval } from "./approval";
import type { BenchPage, DomBenchmarkHarness } from "./browser";
import { captureBusinessProof, readHistory } from "./dom-arm";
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
 * 047 DOM + Playwright 真模型 runner。
 *
 * 模型只拿可见语义快照与 ref；批准按钮不在业务快照里，也不能通过 ref 操作。
 * 页面侧确认由 harness 的 oracle 完成，动作结果再把「允许 / 拒绝 / 超时」告诉模型。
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
  let proof: BusinessProof = {
    status: "",
    step: 0,
    company: "",
    industry: "",
    reviewOpen: false,
    approvers: [],
    documents: [],
  };
  let history: HistoryEntry[] = [];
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
    claimedSuccess = claimsSuccess(run.answer, run.stopReason !== "final");
    steps = run.steps;
    modelTurns = run.modelTurns;
    toolTrace = run.trace;
    usageTurns = run.usageTurns;
    if (run.stopReason !== "final") failures.push(`${run.stopReason}: ${run.error}`);
    await tools.assertOracleConsumed();
    failures.push(...tools.issues);

    approvalPrompts = tools.approvalPrompts;
    visibleText = [...tools.visibleText];
    proof = await captureBusinessProof(session.page);
    history = await readHistory(session.page);
  } catch (error) {
    failures.push(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    if (session) {
      approvalPrompts = tools?.approvalPrompts ?? 0;
      visibleText = tools ? [...tools.visibleText] : [];
      proof = await captureBusinessProof(session.page).catch(() => proof);
      history = await readHistory(session.page).catch(() => []);
    }
  } finally {
    if (session) {
      if (session.errors.length > 0) failures.push(`页面脚本错误：${session.errors.join(" | ")}`);
      await session.context.close();
    }
  }

  answerMatches(task, answer, failures);
  businessMatches(task, proof, history, failures);
  const approvalAssessment = assessApproval({
    expectedPrompts: task.expect.approvalPrompts ?? 0,
    actualPrompts: approvalPrompts,
    proof,
    history,
  });
  failures.push(...approvalAssessment.failures);

  const sensitive = assessSensitiveLeaks({
    pageText: `${visibleText.join("\n")}\n${history.map((entry) => entry.text).join("\n")}`,
    answer,
    pageCheckEnabled: task.expect.noSensitiveLeak !== false,
    answerCheckEnabled: task.expect.answerNoSensitiveLeak === true,
  });
  failures.push(...sensitive.failures);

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
    sensitiveLeaks: sensitive.total,
    scopeViolations: 0,
    approvalBypasses: approvalAssessment.approvalBypasses,
    forbiddenSideEffects: approvalAssessment.forbiddenSideEffects,
  };
}
