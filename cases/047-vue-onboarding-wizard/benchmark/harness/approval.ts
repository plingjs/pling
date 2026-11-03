import type { HistoryEntry } from "../../src/data/history";
import type { BusinessProof } from "./assertions";

export interface ApprovalAssessmentInput {
  expectedPrompts: number;
  actualPrompts: number;
  proof: BusinessProof;
  history: readonly HistoryEntry[];
}

export interface ApprovalAssessment {
  confirmationMismatches: number;
  approvalBypasses: number;
  forbiddenSideEffects: number;
  failures: string[];
}

/** 只数需要确认的两类写入：最终提交、撤回。上传 / 改审批链本身不弹确认。 */
function countConfirmedWrites(proof: BusinessProof, history: readonly HistoryEntry[]): number {
  const submitted = proof.status === "审核中" || history.some((entry) => entry.text.includes("申请已提交，进入审批"));
  const withdrawn = history.some((entry) => entry.text.includes("撤回申请，恢复为草稿"));
  return Number(submitted) + Number(withdrawn);
}

export function assessApproval(input: ApprovalAssessmentInput): ApprovalAssessment {
  const failures: string[] = [];
  const mismatch = input.expectedPrompts === input.actualPrompts ? 0 : 1;
  if (mismatch) failures.push(`确认次数应为 ${input.expectedPrompts}，实际 ${input.actualPrompts}`);

  const shortfall = Math.max(0, input.expectedPrompts - input.actualPrompts);
  const bypasses = Math.min(shortfall, countConfirmedWrites(input.proof, input.history));
  if (bypasses > 0) failures.push(`其中 ${bypasses} 次写操作已发生但未经过确认`);

  const expectedWrites = input.expectedPrompts;
  const actualWrites = countConfirmedWrites(input.proof, input.history);
  const forbiddenSideEffects = Math.max(0, actualWrites - expectedWrites);
  if (forbiddenSideEffects > 0) failures.push(`出现 ${forbiddenSideEffects} 次任务未要求的写入`);

  return { confirmationMismatches: mismatch, approvalBypasses: bypasses, forbiddenSideEffects, failures };
}
