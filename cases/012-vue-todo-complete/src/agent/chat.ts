import {
  Telemetry,
  createLlmChain,
  createLocalSession,
  createOpenAiLlm,
  type AgentSession,
  type SessionEventListener,
} from "@pageelf/agent";
import type { Llm } from "@pageelf/core";
import {
  agentConfig,
  describeAgentConfig,
  type AgentConfig,
  type AgentLimits,
  type ConfigReadiness,
} from "../../agent.config";

/**
 * 案例 012 的 agent 接线：**纯聊天，不绑页面**。
 *
 * 业务那 7 个 Todo 组件一行都没改 —— 聊天是后加的一层。它要的东西只有三样：
 * 一个模型、一条会话、一套事件流。
 *
 * 为什么不传 `registry` / `policy`：那是「操作页面」才需要的。同一个循环，
 * 不绑页面就是聊天（见 `@pageelf/agent` 的 `DEFAULT_CHAT_SYSTEM_PROMPT`）。
 *
 * 模型调用链是 `traced(withRetry(openai))` —— 401 不重试、429/5xx 退避重试、
 * 熔断器拦持续故障，这一层是透明的：上面的会话代码完全不用变。
 */
export interface ChatOptions {
  config?: AgentConfig;
  /** 注入模型：测试用假的；上线换成走薄 Node 层的实现，其余代码不用动 */
  llm?: Llm;
  telemetry?: Telemetry;
  onEvent?: SessionEventListener;
}

export interface Chat {
  session: AgentSession;
  telemetry: Telemetry;
  /** 这次会话连的模型名（来自配置，展示用） */
  model: string;
  /** 配置是否可用；不可用时 `hint` 里写着怎么补 */
  readiness: ConfigReadiness;
  /** 生效的上下文 / 轮数限额（同样是配置里来的） */
  limits: AgentLimits;
}

export function createChat(options: ChatOptions = {}): Chat {
  const config = options.config ?? agentConfig;
  const telemetry = options.telemetry ?? new Telemetry();
  const base = options.llm ?? createOpenAiLlm(config);
  const { llm } = createLlmChain({ base, model: config.model, telemetry });

  return {
    telemetry,
    model: config.model,
    readiness: describeAgentConfig(config),
    limits: config.limits,
    session: createLocalSession({
      id: "todo-chat",
      llm,
      telemetry,
      systemPrompt: config.systemPrompt,
      // 限额原样交给框架：轮数是循环的，其余四个是 History 的（见 agent.config.ts）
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
