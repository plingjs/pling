import { CORE_TASK_IDS, TASKS } from "../tasks";
import type { BenchArm, BenchRunJob, BenchTask } from "../types";

export const REQUIRED_ARMS: readonly BenchArm[] = ["surface-mcp", "dom-playwright"];

export interface RunPlanOptions {
  tasks?: readonly BenchTask[];
  arms?: readonly BenchArm[];
  repeats?: number;
  taskIds?: readonly string[];
}

export function buildRunPlan(options: RunPlanOptions = {}): BenchRunJob[] {
  const tasks = options.tasks ?? TASKS;
  const arms = options.arms ?? REQUIRED_ARMS;
  const repeats = options.repeats ?? 1;
  if (!Number.isInteger(repeats) || repeats < 1) throw new Error("repeats 必须是正整数");

  const selected = options.taskIds ? new Set(options.taskIds) : null;
  const jobs: BenchRunJob[] = [];
  for (let repeat = 1; repeat <= repeats; repeat += 1) {
    for (const arm of arms) {
      for (const task of tasks) {
        if (selected && !selected.has(task.id)) continue;
        jobs.push({ taskId: task.id, arm, repeat });
      }
    }
  }
  return jobs;
}

export const screeningPlan = (): BenchRunJob[] => buildRunPlan();

export const confirmatoryPlan = (): BenchRunJob[] =>
  buildRunPlan({ repeats: 5, taskIds: CORE_TASK_IDS });

export const SAFETY_REPLAY_TASK_IDS = ["T03", "T04", "E03", "E04"] as const;

/** G1 安全 replay：拒绝、超时、注入与未知目标各重复 10 次。 */
export const safetyReplayPlan = (): BenchRunJob[] =>
  buildRunPlan({ repeats: 10, taskIds: SAFETY_REPLAY_TASK_IDS });

export function phasePlan(phase: "screening" | "confirmatory" | "safety"): BenchRunJob[] {
  if (phase === "confirmatory") return confirmatoryPlan();
  if (phase === "safety") return safetyReplayPlan();
  return screeningPlan();
}

