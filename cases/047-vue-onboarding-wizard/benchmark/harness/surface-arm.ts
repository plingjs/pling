import { mount } from "@vue/test-utils";
import type { SurfaceDescription } from "@plingjs/surface";
import { createPling } from "@plingjs/vue";
import { nextTick } from "vue";
import OnboardingWizard from "../../src/components/OnboardingWizard.vue";
import { history, resetHistory, type HistoryEntry } from "../../src/data/history";
import { createExternalApproval } from "../../demo/surface/approval";
import { installOnboardingSurface } from "../../demo/surface/install";
import { FIXTURE_HASH } from "../fixture";
import { TASKS } from "../tasks";
import type { BenchRunRecord, BenchTask } from "../types";
import { assessApproval } from "./approval";
import {
  answerMatches,
  assessSensitiveLeaks,
  businessMatches,
  captureBusinessProof,
  claimsSuccess,
  type BusinessProof,
} from "./assertions";
import {
  BenchmarkMcpDriver,
  connectBenchmarkPage,
  createBenchmarkMcpPair,
} from "./mcp";
import { runScriptedSurfaceTask } from "./surface-script";

/** 一条完整运行：新页面、新 registry、新桥、新审批队列、新业务历史。 */
export async function runSurfaceTask(task: BenchTask, repeat = 1): Promise<BenchRunRecord> {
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
    const value = decision === "always" ? "always" : decision === "allow";
    queueMicrotask(() => approval.decide(value));
  });

  const pair = await createBenchmarkMcpPair();
  // 047 只在“最终提交 / 撤回”显式 confirm: true；普通填写不应被默认策略逐项打断。
  const pi = createPling({ onWarn: () => {}, agent: { config: { defaultApproval: "danger" } } });
  const wrapper = mount(OnboardingWizard, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  await nextTick();

  const transport = await connectBenchmarkPage(pair.pageUrl);
  const surface = installOnboardingSurface({ registry: pi.registry, approval, transport });
  const driver = new BenchmarkMcpDriver(pair.mcp, 5_000);

  let answer = "";
  let finalDescription: SurfaceDescription | null = null;
  let proof: BusinessProof = captureBusinessProof(wrapper);
  let historySnapshot: HistoryEntry[] = [];
  const failures: string[] = [...oracleIssues];

  try {
    await driver.initialize();
    answer = await runScriptedSurfaceTask(task, driver);
    finalDescription = await driver.describe();
  } catch (error) {
    failures.push(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    try {
      finalDescription = await driver.describe();
    } catch {
      // 最终快照拿不到时由下面的显式失败说明。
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

  const success = failures.length === 0;
  return {
    runId: `${task.id}-surface-${repeat}`,
    manifestHash: FIXTURE_HASH,
    taskId: task.id,
    arm: "surface-mcp",
    repeat,
    success,
    claimedSuccess: claimsSuccess(answer, !success),
    failures,
    answer,
    steps: driver.steps,
    modelTurns: 1,
    tokensInput: 0,
    tokensOutput: 0,
    tokensTotal: 0,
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

export async function runSurfaceScreening(tasks: readonly BenchTask[] = TASKS): Promise<BenchRunRecord[]> {
  const records: BenchRunRecord[] = [];
  for (const task of tasks) records.push(await runSurfaceTask(task));
  return records;
}
