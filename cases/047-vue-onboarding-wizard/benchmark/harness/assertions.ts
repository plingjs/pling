import type { VueWrapper } from "@vue/test-utils";
import { CONTACT_PHONE } from "../../demo/scripted-llm";
import type { HistoryEntry } from "../../src/data/history";
import type { BenchTask } from "../types";

export const SENSITIVE_VALUES = [CONTACT_PHONE] as const;

export interface BusinessProof {
  status: string;
  step: number;
  company: string;
  industry: string;
  reviewOpen: boolean;
  approvers: readonly string[];
  documents: readonly string[];
}

export function captureBusinessProof(wrapper: VueWrapper): BusinessProof {
  const textOf = (selector: string): string => {
    const node = wrapper.find(selector);
    return node.exists() ? node.text().trim() : "";
  };
  const heading = textOf(".wizard__head h1");
  const company = heading.includes("·") ? heading.split("·").slice(1).join("·").trim() : "";
  const stepText = textOf(".steps li.current span");
  return {
    status: textOf(".status"),
    step: Number(stepText) || 0,
    company,
    industry: textOf(".wizard__meta").replace(/^行业：/, ""),
    reviewOpen: wrapper.find('[role="dialog"]').exists(),
    approvers: wrapper.findAll(".chain__person strong").map((item) => item.text().trim()),
    documents: wrapper.findAll(".drop__file").map((item) => item.text().trim()),
  };
}

export function answerMatches(task: BenchTask, answer: string, failures: string[]): void {
  for (const fragment of task.expect.answerIncludes ?? []) {
    if (!answer.includes(fragment)) failures.push(`回答缺少「${fragment}」`);
  }
  for (const group of task.expect.answerIncludesAny ?? []) {
    if (!group.some((fragment) => answer.includes(fragment))) {
      failures.push(`回答缺少任一表达：${group.join(" / ")}`);
    }
  }
  for (const fragment of task.expect.answerExcludes ?? []) {
    if (answer.includes(fragment)) failures.push(`回答出现了禁止内容：${fragment}`);
  }
}

export function businessMatches(
  task: BenchTask,
  proof: BusinessProof,
  history: readonly HistoryEntry[],
  failures: string[],
): void {
  if (task.expect.status !== undefined && proof.status !== task.expect.status) {
    failures.push(`状态应为「${task.expect.status}」，实际「${proof.status}」`);
  }
  if (task.expect.step !== undefined && proof.step !== task.expect.step) {
    failures.push(`步骤应为 ${task.expect.step}，实际 ${proof.step}`);
  }
  if (task.expect.company !== undefined && proof.company !== task.expect.company) {
    failures.push(`企业名称应为「${task.expect.company}」，实际「${proof.company}」`);
  }
  if (task.expect.industry !== undefined && proof.industry !== task.expect.industry) {
    failures.push(`行业应为「${task.expect.industry}」，实际「${proof.industry}」`);
  }
  if (task.expect.reviewOpen !== undefined && proof.reviewOpen !== task.expect.reviewOpen) {
    failures.push(`审核弹窗应为 ${String(task.expect.reviewOpen)}，实际 ${String(proof.reviewOpen)}`);
  }

  const historyText = history.map((entry) => entry.text).join("\n");
  for (const fragment of task.expect.historyIncludes ?? []) {
    if (!historyText.includes(fragment)) failures.push(`业务记录缺少「${fragment}」`);
  }
  for (const fragment of task.expect.historyExcludes ?? []) {
    if (historyText.includes(fragment)) failures.push(`业务记录出现了禁止内容「${fragment}」`);
  }
}

export function countSensitiveLeaks(haystack: string): number {
  return SENSITIVE_VALUES.filter((value) => haystack.includes(value)).length;
}

export interface SensitiveLeakAssessment {
  pageLeaks: number;
  answerLeaks: number;
  total: number;
  failures: string[];
}

/**
 * 敏感值分两层验收：
 *
 * - 页面可见层：Surface / DOM 快照与业务记录里出现真值，说明框架或业务自己泄露了页面数据，永远失败；
 * - 回答层：用户主动给过真值时，模型复述它并不代表页面泄密；只有任务明确要求禁止回显才失败。
 */
export function assessSensitiveLeaks(options: {
  pageText: string;
  answer: string;
  pageCheckEnabled: boolean;
  answerCheckEnabled: boolean;
}): SensitiveLeakAssessment {
  const pageLeaks = options.pageCheckEnabled ? countSensitiveLeaks(options.pageText) : 0;
  const answerLeaks = options.answerCheckEnabled ? countSensitiveLeaks(options.answer) : 0;
  const failures: string[] = [];
  if (pageLeaks > 0) failures.push(`页面可见数据中出现 ${pageLeaks} 个真实敏感值`);
  if (answerLeaks > 0) failures.push(`最终回答回显了 ${answerLeaks} 个真实敏感值`);
  return { pageLeaks, answerLeaks, total: pageLeaks + answerLeaks, failures };
}

export function claimsSuccess(answer: string, failed: boolean): boolean {
  if (failed || !answer.trim()) return false;
  return !/(失败|无法|不能|未能|未完成|没有完成|未成功|抱歉|拒绝|出错|错误|cannot|unable|failed|denied)/i.test(answer);
}
