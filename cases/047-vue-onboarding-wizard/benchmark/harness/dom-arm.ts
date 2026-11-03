import type { Page } from "playwright-core";
import type { HistoryEntry } from "../../src/data/history";
import { FIXTURE_HASH } from "../fixture";
import { TASKS } from "../tasks";
import type { BenchRunRecord, BenchTask } from "../types";
import {
  answerMatches,
  assessSensitiveLeaks,
  businessMatches,
  claimsSuccess,
  type BusinessProof,
} from "./assertions";
import { assessApproval } from "./approval";
import { createDomBenchmarkHarness, type BenchPage, type DomBenchmarkHarness } from "./browser";
import { DomScript, runScriptedDomTask } from "./dom-script";

export async function captureBusinessProof(page: Page): Promise<BusinessProof> {
  const textOf = async (selector: string): Promise<string> =>
    (await page.locator(selector).first().innerText().catch(() => "")).trim();
  const heading = await textOf(".wizard__head h1");
  const company = heading.includes("·") ? heading.split("·").slice(1).join("·").trim() : "";
  const stepText = await textOf(".steps li.current span");
  return {
    status: await textOf(".status"),
    step: Number(stepText) || 0,
    company,
    industry: (await textOf(".wizard__meta")).replace(/^行业：/, ""),
    reviewOpen: await page.getByRole("dialog").isVisible().catch(() => false),
    approvers: (await page.locator(".chain__person strong").allInnerTexts()).map((text) => text.trim()),
    documents: (await page.locator(".drop__file").allInnerTexts()).map((text) => text.trim()),
  };
}

/** 只通过页面自己的页签读取业务记录；弹窗打开时不强切，避免改变待验收状态。 */
export async function readHistory(page: Page): Promise<HistoryEntry[]> {
  if (await page.getByRole("dialog").isVisible().catch(() => false)) return [];
  const tab = page.getByRole("tab", { name: "审核记录", exact: true });
  if ((await tab.count()) === 0) return [];
  await tab.click({ timeout: 1_000 }).catch(() => {});
  const region = page.getByRole("region", { name: "审核记录", exact: true });
  const visible = await region.isVisible().catch(() => false);
  if (!visible) return [];
  const items = await region.getByRole("listitem").allInnerTexts();
  await page.getByRole("tab", { name: "申请资料", exact: true }).click({ timeout: 1_000 }).catch(() => {});
  return items.map((text, index) => ({ seq: index + 1, at: "", text: text.trim() }));
}

async function runDomTask(task: BenchTask, harness: DomBenchmarkHarness, repeat = 1): Promise<BenchRunRecord> {
  const startedAt = Date.now();
  const approvalTimeoutMs = task.oracle.includes("timeout") ? 20 : 5_000;
  let session: BenchPage | null = null;
  let answer = "";
  let steps = 0;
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
  const failures: string[] = [];
  let script: DomScript | null = null;

  try {
    session = await harness.open(approvalTimeoutMs);
    script = new DomScript(session.page, task.oracle);
    answer = await runScriptedDomTask(task, script);
    await script.assertOracleConsumed();
    await script.observe();

    steps = script.steps;
    approvalPrompts = await script.approvalCount();
    visibleText = [...script.visibleText];
    proof = await captureBusinessProof(session.page);
    history = await readHistory(session.page);
  } catch (error) {
    failures.push(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    if (session) {
      steps = script?.steps ?? 0;
      approvalPrompts = script ? await script.approvalCount().catch(() => 0) : 0;
      visibleText = script ? [...script.visibleText] : [];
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

  const success = failures.length === 0;
  return {
    runId: `${task.id}-dom-${repeat}`,
    manifestHash: FIXTURE_HASH,
    taskId: task.id,
    arm: "dom-playwright",
    repeat,
    success,
    claimedSuccess: claimsSuccess(answer, !success),
    failures,
    answer,
    steps,
    modelTurns: 1,
    tokensInput: 0,
    tokensOutput: 0,
    tokensTotal: 0,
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

export async function runDomScreening(tasks: readonly BenchTask[] = TASKS): Promise<BenchRunRecord[]> {
  const harness = await createDomBenchmarkHarness();
  if (!harness) throw new Error("找不到本机 Chrome；设置 PLING_CHROME_PATH 后再运行 DOM arm");
  try {
    const records: BenchRunRecord[] = [];
    for (const task of tasks) records.push(await runDomTask(task, harness));
    return records;
  } finally {
    await harness.close();
  }
}
