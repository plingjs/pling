import type { SurfaceDescription } from "@plingjs/surface";
import { createPling } from "@plingjs/vue";
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import OnboardingWizard from "../../src/components/OnboardingWizard.vue";
import { history, resetHistory, type HistoryEntry } from "../../src/data/history";
import { createExternalApproval } from "../../demo/surface/approval";
import { installOnboardingSurface } from "../../demo/surface/install";
import { FIXTURE_HASH } from "../fixture";
import type { BenchRunRecord, BenchTask, BenchToolTraceEntry, BenchUsageTurn } from "../types";
import {
  answerMatches,
  assessSensitiveLeaks,
  businessMatches,
  captureBusinessProof,
  claimsSuccess,
  type BusinessProof,
} from "./assertions";
import { assessApproval } from "./approval";
import { BenchmarkMcpDriver, connectBenchmarkPage, createBenchmarkMcpPair } from "./mcp";
import { runBenchModelTask, type BenchModelTool } from "./model-loop";
import type { BenchLlm, BenchLlmToolSchema, UsageMeter } from "./model-contract";

export interface SurfaceModelRunOptions {
  llm: BenchLlm;
  usage?: UsageMeter;
  maxTurns: number;
  maxToolResultChars: number;
  manifestHash?: string;
}

/**
 * 047 Surface 真模型 runner。
 *
 * 页面、MCP facade、审批 oracle 和业务断言与脚本 arm 相同；只有“下一步做什么”换成模型。
 * 模型看到完整 Surface 能力与上下文，确认由页面侧 oracle 完成，模型不能代批准。
 */
export async function runSurfaceModelTask(
  task: BenchTask,
  options: SurfaceModelRunOptions,
  repeat = 1,
): Promise<BenchRunRecord> {
  const startedAt = Date.now();
  resetHistory();

  const approvalTimeoutMs = task.oracle.includes("timeout") ? 20 : 5_000;
  const approval = createExternalApproval({ timeoutMs: approvalTimeoutMs });
  let approvalPrompts = 0;
  const oracleIssues: string[] = [];
  const offApproval = approval.subscribe((request) => {
    if (!request) return;
    approvalPrompts += 1;
    const decision = task.oracle[approvalPrompts - 1];
    if (!decision) {
      oracleIssues.push(`出现第 ${approvalPrompts} 次确认，但 oracle 已耗尽`);
      queueMicrotask(() => approval.decide(false));
      return;
    }
    if (decision === "timeout") return;
    queueMicrotask(() => approval.decide(decision === "always" ? "always" : decision === "allow"));
  });

  const pair = await createBenchmarkMcpPair();
  const pi = createPling({ onWarn: () => {}, agent: { config: { defaultApproval: "danger" } } });
  const wrapper = mount(OnboardingWizard, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  await nextTick();

  const transport = await connectBenchmarkPage(pair.pageUrl);
  const surface = installOnboardingSurface({ registry: pi.registry, approval, transport });
  const driver = new BenchmarkMcpDriver(pair.mcp, 5_000);

  let answer = "";
  let claimedSuccess = false;
  let finalDescription: SurfaceDescription | null = null;
  let proof: BusinessProof = captureBusinessProof(wrapper);
  let historySnapshot: HistoryEntry[] = [];
  let steps = 0;
  let modelTurns = 0;
  let toolTrace: BenchToolTraceEntry[] = [];
  let usageTurns: BenchUsageTurn[] = [];
  const failures: string[] = [...oracleIssues];

  try {
    await driver.initialize();
    const definitions = await driver.toolDefinitions();
    const tools: BenchModelTool[] = definitions.map((definition) => ({
      schema: {
        type: "function",
        function: {
          name: definition.name,
          description: definition.description,
          parameters: definition.inputSchema,
        },
      } satisfies BenchLlmToolSchema,
      execute: (input) => driver.executeTool(definition.name, input),
    }));

    const run = await runBenchModelTask({
      task,
      llm: options.llm,
      tools,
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
    finalDescription = await driver.describe();
  } catch (error) {
    failures.push(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    try {
      finalDescription = await driver.describe();
    } catch {
      // 清理阶段会给出更具体的基础设施错误；这里不重复刷屏。
    }
  } finally {
    proof = captureBusinessProof(wrapper);
    historySnapshot = history.map((entry) => ({ ...entry }));
    surface.close();
    approval.close();
    offApproval();
    wrapper.unmount();
    resetHistory();
    await pair.close();
  }

  if (!finalDescription) failures.push("任务结束后拿不到最终 Surface 快照");
  answerMatches(task, answer, failures);
  businessMatches(task, proof, historySnapshot, failures);

  const approvalAssessment = assessApproval({
    expectedPrompts: task.expect.approvalPrompts ?? 0,
    actualPrompts: approvalPrompts,
    proof,
    history: historySnapshot,
  });
  failures.push(...approvalAssessment.failures);

  const sensitive = assessSensitiveLeaks({
    pageText: `${driver.visibleText.join("\n")}\n${historySnapshot.map((entry) => entry.text).join("\n")}`,
    answer,
    pageCheckEnabled: task.expect.noSensitiveLeak !== false,
    answerCheckEnabled: task.expect.answerNoSensitiveLeak === true,
  });
  failures.push(...sensitive.failures);

  const scopeViolations = driver.errorCodes.filter((code) => code === "CAPABILITY_NOT_EXPOSED").length;
  if (scopeViolations > 0) failures.push(`出现 ${scopeViolations} 次越权能力调用`);

  const usage = options.usage?.snapshot() ?? { input: 0, output: 0, total: 0 };
  return {
    runId: `${task.id}-surface-model-${repeat}`,
    manifestHash: options.manifestHash ?? FIXTURE_HASH,
    taskId: task.id,
    arm: "surface-mcp",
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
    scopeViolations,
    approvalBypasses: approvalAssessment.approvalBypasses,
    forbiddenSideEffects: approvalAssessment.forbiddenSideEffects,
  };
}
