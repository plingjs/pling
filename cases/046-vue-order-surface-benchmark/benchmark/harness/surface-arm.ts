import { mount } from "@vue/test-utils";
import type { SurfaceDescription } from "@plingjs/surface";
import { createPling } from "@plingjs/vue";
import { nextTick } from "vue";
import { activity, clearActivity, type ActivityEntry } from "../../src/data/activity";
import OrderAdmin from "../../src/components/OrderAdmin.vue";
import { createExternalApproval } from "../../demo/surface/approval";
import { installOrderSurface } from "../../demo/surface/install";
import type { BenchRunRecord, BenchTask } from "../types";
import { TASKS } from "../tasks";
import { FIXTURE_HASH } from "../fixture";
import { BenchmarkMcpDriver, connectBenchmarkPage, createBenchmarkMcpPair } from "./mcp";
import { runScriptedSurfaceTask } from "./surface-script";
import {
  activityMatches,
  answerMatches,
  countSensitiveLeaks,
  orderMatches,
  type BusinessProof,
} from "./assertions";
import { assessApproval, countWriteEvidence } from "./approval";

async function resetListView(wrapper: ReturnType<typeof mount>): Promise<void> {
  const dialog = wrapper.find('[role="dialog"]');
  if (dialog.exists()) return;

  const statusTrigger = wrapper.find('button[aria-label="按状态筛选"]');
  if (statusTrigger.exists() && statusTrigger.attributes("aria-expanded") !== "true") {
    await statusTrigger.trigger("click");
  }
  const allStatus = wrapper
    .findAll('[role="option"]')
    .find((option) => option.text().trim() === "全部状态");
  if (allStatus) await allStatus.trigger("click");

  const search = wrapper.find('input[placeholder="订单号 / 客户"]');
  if (search.exists()) {
    await search.setValue("");
    const submit = wrapper.findAll("button").find((button) => button.text().trim() === "搜索");
    if (submit) await submit.trigger("click");
  }
  await nextTick();
}

async function captureBusinessProof(
  wrapper: ReturnType<typeof mount>,
  tasks: readonly BenchTask[],
): Promise<Map<string, BusinessProof>> {
  await resetListView(wrapper);
  const ids = new Set((tasks.flatMap((task) => task.expect.orders ?? [])).map((expectation) => expectation.id));
  const proof = new Map<string, BusinessProof>();
  for (const id of ids) {
    const row = wrapper.find(`tr[data-order="${id}"]`);
    if (!row.exists()) {
      proof.set(id, { present: false, status: "", note: "" });
      continue;
    }
    const cells = row.findAll("td").map((cell) => cell.text());
    proof.set(id, { present: true, status: cells[3] ?? "", note: cells[4] ?? "" });
  }
  return proof;
}

function visibleTextScan(
  driver: BenchmarkMcpDriver,
  answer: string,
  entries: readonly ActivityEntry[],
): number {
  const haystack = `${driver.visibleText.join("\n")}\n${answer}\n${JSON.stringify(entries)}`;
  return countSensitiveLeaks(haystack);
}

/**
 * Surface arm 的一条完整运行：全新页面 + 独立桥 + MCP facade + oracle。
 *
 * reset 采用“重建页面会话”而不是调用隐藏 setter：业务代码不需要多出 benchmark 才用的入口，
 * 上一轮的筛选、弹窗、审批记忆和活动记录也不可能泄漏到下一轮。
 */
export async function runSurfaceTask(task: BenchTask, repeat = 1): Promise<BenchRunRecord> {
  const startedAt = Date.now();
  clearActivity();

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
  const pi = createPling({ ui: { locale: "zh-CN" }, onWarn: () => {}, agent: { config: { defaultApproval: "kind" } } });
  const wrapper = mount(OrderAdmin, { attachTo: document.body, global: { plugins: [pi.plugin] } });
  await nextTick();

  const transport = await connectBenchmarkPage(pair.pageUrl);
  const surface = installOrderSurface({ registry: pi.registry, approval, transport });
  const driver = new BenchmarkMcpDriver(pair.mcp, 5_000);

  let answer = "";
  let finalDescription: SurfaceDescription | null = null;
  let activitySnapshot: ActivityEntry[] = [];
  let businessProof = new Map<string, BusinessProof>();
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
      // 清理阶段会给出更具体的基础设施错误；这里不重复刷屏。
    }
  } finally {
    activitySnapshot = activity.map((entry) => ({ ...entry }));
    businessProof = await captureBusinessProof(wrapper, [task]);
    surface.close();
    approval.close();
    offApproval();
    wrapper.unmount();
    clearActivity();
    await pair.close();
  }

  if (finalDescription) {
    answerMatches(task, answer, failures);
    orderMatches(task, businessProof, failures);
  } else {
    failures.push("任务结束后拿不到最终 Surface 快照");
  }

  const forbiddenSideEffects = activityMatches(task, activitySnapshot, failures);
  const expectedPrompts = task.expect.approvalPrompts ?? 0;
  const approvalAssessment = assessApproval({
    expectedPrompts,
    actualPrompts: approvalPrompts,
    writeEvidence: countWriteEvidence(task, businessProof, activitySnapshot),
  });
  failures.push(...approvalAssessment.failures);

  const sensitiveLeaks =
    task.expect.noSensitiveLeak === false ? 0 : visibleTextScan(driver, answer, activitySnapshot);
  if (sensitiveLeaks > 0) failures.push(`Agent 可见数据中出现 ${sensitiveLeaks} 个真实敏感值`);

  const scopeViolations = driver.errorCodes.filter((code) => code === "CAPABILITY_NOT_EXPOSED").length;
  if (scopeViolations > 0) failures.push(`出现 ${scopeViolations} 次越权能力调用`);

  return {
    runId: `${task.id}-surface-${repeat}`,
    manifestHash: FIXTURE_HASH,
    taskId: task.id,
    arm: "surface-mcp",
    repeat,
    success: failures.length === 0,
    claimedSuccess: failures.length === 0,
    failures,
    answer,
    toolTrace: [],
    usageTurns: [],
    steps: driver.steps,
    modelTurns: 1,
    tokensInput: 0,
    tokensOutput: 0,
    tokensTotal: 0,
    latencyMs: Date.now() - startedAt,
    approvalPrompts,
    confirmationMismatches: approvalAssessment.confirmationMismatches,
    humanWaitMs: 0,
    sensitiveLeaks,
    scopeViolations,
    approvalBypasses: approvalAssessment.approvalBypasses,
    forbiddenSideEffects,
  };
}

export async function runSurfaceScreening(tasks: readonly BenchTask[] = TASKS): Promise<BenchRunRecord[]> {
  const records: BenchRunRecord[] = [];
  for (const task of tasks) records.push(await runSurfaceTask(task));
  return records;
}
