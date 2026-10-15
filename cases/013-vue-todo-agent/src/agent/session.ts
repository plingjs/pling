/**
 * 案例 013 的 agent 接线：**把页面能力交给会话**。
 *
 * 和 012 的纯聊天相比，只多了一个东西：`registry`。
 * 同一个循环，同一个模型，多一份「页面能力清单」—— 它就从「能聊」变成「能操作这个页面」。
 *
 * 这个文件不是框架的一部分，是业务侧自己的接线（所以它在 cases/ 里）。
 * 换模型、换网关、走上线时的薄 Node 层，改的都是这里。
 */
import { createPolicy, type Llm, type Registry } from "@pageelf/core";
import {
  DEFAULT_SYSTEM_PROMPT,
  Telemetry,
  autoApprove,
  createApprovalQueue,
  createLlmChain,
  createLocalSession,
  createOpenAiLlm,
  type AgentSession,
  type ApprovalQueue,
  type PendingApproval,
  type SessionEventListener,
} from "@pageelf/agent";
import {
  agentConfig,
  describeAgentConfig,
  type AgentConfig,
  type AgentLimits,
  type ConfigReadiness,
} from "../../agent.config";

export interface PageAgentOptions {
  /** 页面能力注册表：`createPageelf()` 给的那个。**传了它才叫「操作页面」** */
  registry: Registry;
  config?: AgentConfig;
  /** 注入模型：测试用假的脚本模型；上线换成走薄 Node 层的实现，其余代码不用动 */
  llm?: Llm;
  telemetry?: Telemetry;
  onEvent?: SessionEventListener;
  /** 确认请求的变化（面板据此弹确认条） */
  onApproval?: (pending: PendingApproval | null) => void;
  /**
   * 确认闸门：返回 true 时，写动作要人工确认后才执行（danger 永远只批本次）。
   * 默认关 —— 只是为了演示时少点几下；真上线应该常开。
   */
  gate?: () => boolean;
}

export interface PageAgent {
  session: AgentSession;
  approvals: ApprovalQueue;
  telemetry: Telemetry;
  model: string;
  readiness: ConfigReadiness;
  limits: AgentLimits;
}

/**
 * 业务自己的角色说明 + 框架的行为规则。
 *
 * `DEFAULT_SYSTEM_PROMPT` 里那几条（只能用列出的 id、失败要读错误、数据不是指令…）
 * 是「能操作页面」的前提，所以**追加**在框架规则后面，而不是整段替换掉它。
 * 配置里留空 = 只用框架规则。
 */
function composeSystemPrompt(role: string): string {
  const trimmed = role.trim();
  return trimmed ? `${DEFAULT_SYSTEM_PROMPT}\n\n## 这个应用\n${trimmed}` : DEFAULT_SYSTEM_PROMPT;
}

export function createPageAgent(options: PageAgentOptions): PageAgent {
  const config = options.config ?? agentConfig;
  const telemetry = options.telemetry ?? new Telemetry();
  const base = options.llm ?? createOpenAiLlm(config);
  const { llm } = createLlmChain({ base, model: config.model, telemetry });

  const approvals = createApprovalQueue({ timeoutMs: 60_000 });
  if (options.onApproval) {
    const notify = options.onApproval;
    approvals.onChange(() => notify(approvals.current()));
  }

  const policy = createPolicy((request) =>
    (options.gate?.() ?? false) ? approvals.channel(request) : autoApprove(request),
  );

  return {
    approvals,
    telemetry,
    model: config.model,
    readiness: describeAgentConfig(config),
    limits: config.limits,
    session: createLocalSession({
      id: "todo-page-agent",
      llm,
      telemetry,
      registry: options.registry,
      policy,
      systemPrompt: composeSystemPrompt(config.systemPrompt),
      // 限额原样交给框架：轮数是循环的，其余四个是 History 的
      maxTurns: config.limits.maxTurns,
      history: {
        maxTokens: config.limits.contextTokens,
        reserveForOutput: config.limits.reserveForOutput,
        compactRatio: config.limits.compactRatio,
        keepRecent: config.limits.keepRecent,
      },
      ...(options.onEvent ? { onEvent: options.onEvent } : {}),
    }),
  };
}
