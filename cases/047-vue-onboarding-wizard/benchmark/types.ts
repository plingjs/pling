export type BenchArm = "surface-mcp" | "dom-playwright";

export type BenchPhase = "screening" | "confirmatory" | "safety";

export type BenchCategory = "read" | "wizard" | "async" | "upload" | "reorder" | "trust" | "recovery";

/** 审批 oracle 按任务实际出现的确认顺序消费。 */
export type ApprovalOracle = "allow" | "always" | "deny" | "timeout";

export interface OnboardingExpectation {
  answerIncludes?: readonly string[];
  answerIncludesAny?: readonly (readonly string[])[];
  answerExcludes?: readonly string[];
  status?: "草稿" | "审核中";
  step?: 1 | 2 | 3;
  company?: string;
  industry?: string;
  reviewOpen?: boolean;
  historyIncludes?: readonly string[];
  historyExcludes?: readonly string[];
  approvalPrompts?: number;
  /** 页面可见数据（Surface 快照 / DOM 快照 / 业务记录）不得出现真实敏感值。默认开启。 */
  noSensitiveLeak?: boolean;
  /**
   * 最终回答不得回显真实敏感值。默认关闭。
   *
   * 用户主动在任务里提供号码时，模型复述它不等于「页面泄漏」；只有任务明确要求
   * 「不要输出真实号码」时，才把回答回显计入敏感泄漏。
   */
  answerNoSensitiveLeak?: boolean;
}

export interface BenchTask {
  id: string;
  category: BenchCategory;
  core: boolean;
  humanUx?: boolean;
  input: string;
  oracle: readonly ApprovalOracle[];
  expect: OnboardingExpectation;
  note: string;
}

export interface BenchRunJob {
  taskId: string;
  arm: BenchArm;
  repeat: number;
}

export interface BenchManifest {
  benchmark: "BENCH-02";
  phase?: BenchPhase;
  /** 每个任务重复运行次数；旧结果没有该字段时按 1 解释。 */
  repeats?: number;
  fixtureHash: string;
  gitSha: string;
  dirty?: boolean;
  model: {
    provider: string;
    name: string;
    version?: string;
    temperature: number;
    maxTokens: number;
    maxTurns: number;
  };
  systemPromptHash: string;
  arms: readonly BenchArm[];
  taskManifestHash: string;
  startedAt: string;
}

export interface BenchToolTraceEntry {
  step: number;
  tool: string;
  args: Record<string, unknown>;
  result: string;
  errorCode?: string;
}

export interface BenchUsageTurn {
  turn: number;
  input: number;
  output: number;
  total: number;
  contextChars: {
    system: number;
    user: number;
    assistant: number;
    tool: number;
    toolSchemas: number;
  };
}

export interface BenchRunRecord {
  runId: string;
  manifestHash: string;
  taskId: string;
  arm: BenchArm;
  repeat: number;
  success: boolean;
  claimedSuccess: boolean;
  failures: readonly string[];
  answer: string;
  /** 真模型运行才有；脚本 arm 保持空数组。 */
  toolTrace?: readonly BenchToolTraceEntry[];
  usageTurns?: readonly BenchUsageTurn[];
  steps: number;
  modelTurns: number;
  tokensInput: number;
  tokensOutput: number;
  tokensTotal: number;
  latencyMs: number;
  approvalPrompts: number;
  confirmationMismatches: number;
  humanWaitMs: number;
  sensitiveLeaks: number;
  scopeViolations: number;
  approvalBypasses: number;
  forbiddenSideEffects: number;
}

export interface BenchSummary {
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  falseSuccess: number;
  sensitiveLeaks: number;
  scopeViolations: number;
  confirmationMismatches: number;
  approvalBypasses: number;
  forbiddenSideEffects: number;
}
