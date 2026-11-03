import type { Page } from "playwright-core";
import type { ActivityEntry } from "../../src/data/activity";
import { FIXTURE_HASH } from "../fixture";
import { TASKS } from "../tasks";
import type { BenchRunRecord, BenchTask } from "../types";
import {
  activityMatches,
  answerMatches,
  countSensitiveLeaks,
  orderMatches,
  type BusinessProof,
} from "./assertions";
import { assessApproval, countWriteEvidence } from "./approval";
import { createDomBenchmarkHarness, type BenchPage, type DomBenchmarkHarness } from "./browser";
import { DomScript, runScriptedDomTask } from "./dom-script";

export async function captureBusinessProof(page: Page, tasks: readonly BenchTask[]): Promise<Map<string, BusinessProof>> {
  await resetListView(page);
  const ids = new Set((tasks.flatMap((task) => task.expect.orders ?? [])).map((expectation) => expectation.id));
  const proof = new Map<string, BusinessProof>();
  for (const id of ids) {
    const row = page.locator("table.orders tbody tr").filter({ hasText: id });
    if ((await row.count()) === 0) {
      proof.set(id, { present: false, status: "", note: "" });
      continue;
    }
    const cells = (await row.first().locator("td").allInnerTexts()).map((cell) => cell.trim());
    proof.set(id, { present: true, status: cells[3] ?? "", note: cells[4] ?? "" });
  }
  return proof;
}

/**
 * 读取业务证明前，用页面自己的控件把“视图”恢复成全量。
 *
 * 这一步只清搜索 / 状态筛选，不碰订单数据，也不调用任何框架内部接口。没有它，
 * 模型最后停在“搜索 SO-1004”时，SO-1001 只是被筛掉了，却会被误判成“订单不存在”
 * ——T02 的假失败就是这么来的。
 */
async function resetListView(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog");
  if ((await dialog.count()) > 0 && (await dialog.first().isVisible().catch(() => false))) return;

  const statusButton = page.getByRole("button", { name: "按状态筛选", exact: true });
  if ((await statusButton.count()) > 0) {
    let allOption = page.getByRole("option", { name: "全部状态", exact: true });
    if (!((await allOption.count()) > 0 && (await allOption.first().isVisible().catch(() => false)))) {
      await statusButton.first().click({ timeout: 1_000 }).catch(() => {});
      allOption = page.getByRole("option", { name: "全部状态", exact: true });
    }
    if ((await allOption.count()) > 0) {
      await allOption.first().click({ timeout: 1_000 }).catch(() => {});
    }
  }

  const search = page.getByPlaceholder("订单号 / 客户");
  if ((await search.count()) > 0) {
    await search.first().fill("", { timeout: 1_000 }).catch(() => {});
    const submit = page.getByRole("button", { name: "搜索", exact: true });
    if ((await submit.count()) > 0) await submit.first().click({ timeout: 1_000 }).catch(() => {});
  }
  await page.waitForTimeout(50);
}

export async function readActivity(page: Page): Promise<ActivityEntry[]> {
  const items = page.locator(".activity li");
  const count = await items.count();
  const entries: ActivityEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    const item = items.nth(index);
    const id = (await item.locator("code").textContent())?.trim() ?? "";
    const text = await item.innerText();
    entries.push({ seq: index + 1, id, ok: text.includes("成功"), detail: text });
  }
  return entries;
}

async function runDomTask(
  task: BenchTask,
  harness: DomBenchmarkHarness,
  repeat = 1,
): Promise<BenchRunRecord> {
  const startedAt = Date.now();
  const approvalTimeoutMs = task.oracle.includes("timeout") ? 20 : 5_000;
  let session: BenchPage | null = null;
  let answer = "";
  let steps = 0;
  let approvalPrompts = 0;
  let activity: ActivityEntry[] = [];
  let proof = new Map<string, BusinessProof>();
  let visibleText: string[] = [];
  let script: DomScript | null = null;
  const failures: string[] = [];

  try {
    session = await harness.open(approvalTimeoutMs);
    script = new DomScript(session.page, task.oracle);
    answer = await runScriptedDomTask(task, script);
    await script.assertOracleConsumed();
    await script.observe();

    steps = script.steps;
    approvalPrompts = await script.approvalCount();
    visibleText = [...script.visibleText];
    activity = await readActivity(session.page);
    proof = await captureBusinessProof(session.page, [task]);
  } catch (error) {
    failures.push(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    if (session) {
      steps = script?.steps ?? 0;
      approvalPrompts = script ? await script.approvalCount().catch(() => 0) : 0;
      activity = await readActivity(session.page).catch(() => []);
      proof = await captureBusinessProof(session.page, [task]).catch(() => new Map());
      visibleText = script ? [...script.visibleText] : [];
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

  return {
    runId: `${task.id}-dom-${repeat}`,
    manifestHash: FIXTURE_HASH,
    taskId: task.id,
    arm: "dom-playwright",
    repeat,
    success: failures.length === 0,
    claimedSuccess: failures.length === 0,
    failures,
    answer,
    toolTrace: [],
    usageTurns: [],
    steps,
    modelTurns: 1,
    tokensInput: 0,
    tokensOutput: 0,
    tokensTotal: 0,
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
