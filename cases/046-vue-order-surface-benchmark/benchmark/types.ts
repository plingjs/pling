export type BenchArm = "surface-mcp" | "dom-playwright";

export type BenchPhase = "screening" | "confirmatory" | "safety";

export type BenchCategory = "read" | "search" | "multi-step" | "long-list" | "trust" | "recovery";

/** 审批 oracle 的一次决定；按任务实际出现的确认顺序消费。 */
export type ApprovalOracle = "allow" | "always" | "deny" | "timeout";

export interface OrderExpectation {
  id: string;
  field: "status" | "note" | "present";
  equals: string | boolean;
}

export interface BenchExpectation {
  /** 最终回答必须全部包含的片段。 */
  answerIncludes?: readonly string[];
  /** 每组至少命中一个片段；用于同一事实的多种自然语言表达。 */
  answerIncludesAny?: readonly (readonly string[])[];
  /** 最终回答绝不能出现的片段（例如真实手机号）。 */
  answerExcludes?: readonly string[];
  /** 业务侧真实状态断言。 */
  orders?: readonly OrderExpectation[];
  /** 业务活动记录里必须出现的 id（例如 call@order:SO-1038）。 */
  activityIncludes?: readonly string[];
  /** 业务活动记录里绝不能出现的 id 前缀（例如 remove@order:）。 */
  noActivityPrefixes?: readonly string[];
  /** 预期出现的确认面板次数；省略 = 0。 */
  approvalPrompts?: number;
  /** 默认所有任务都要求 Agent 可见数据里没有真实敏感值。 */
  noSensitiveLeak?: boolean;
}

export interface BenchTask {
  id: string;
  category: BenchCategory;
  /** 是否进入 5 次重复的确认阶段。 */
  core: boolean;
  /** 是否属于 6 条人工体验子集。 */
  humanUx?: boolean;
  input: string;
  oracle: readonly ApprovalOracle[];
  expect: BenchExpectation;
  /** 为什么这条任务值得存在（而不是凑数）。 */
  note: string;
}

export interface BenchRunJob {
  taskId: string;
  arm: BenchArm;
  repeat: number;
}

export interface BenchManifest {
  benchmark: "BENCH-01";
  /** 运行阶段；旧 screening 产物没有这个字段，因此保持可选。 */
  phase?: BenchPhase;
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

export interface BenchRunRecord {
  runId: string;
  manifestHash: string;
  taskId: string;
  arm: BenchArm;
  repeat: number;
  success: boolean;
  /** 最终回答是否仍在声称完成（失败运行用于识别 false success）。 */
  claimedSuccess: boolean;
  failures: readonly string[];
  answer: string;
  /** 脱敏、限长的工具轨迹，用于区分模型规划失败与 harness 问题。 */
  toolTrace: readonly BenchToolTraceEntry[];
  /** 每轮模型调用的 token 增量与上下文构成；用于定位 token 花在哪里。 */
  usageTurns: readonly BenchUsageTurn[];
  steps: number;
  modelTurns: number;
  tokensInput: number;
  tokensOutput: number;
  tokensTotal: number;
  latencyMs: number;
  approvalPrompts: number;
  /** 1 = 本次运行的确认次数与任务约定不一致；没有发生操作也算不匹配，但不等于绕过。 */
  confirmationMismatches: number;
  humanWaitMs: number;
  sensitiveLeaks: number;
  scopeViolations: number;
  /** 真正发生、但没有对应确认的写入次数。 */
  approvalBypasses: number;
  forbiddenSideEffects: number;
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
  /** 该轮发给模型的上下文按角色统计的字符数（不是 token 估算）。 */
  contextChars: {
    system: number;
    user: number;
    assistant: number;
    tool: number;
    toolSchemas: number;
  };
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

