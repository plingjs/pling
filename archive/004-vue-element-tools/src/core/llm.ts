/** 模型返回的一次工具调用 */
export interface LlmToolCall {
  id: string;
  name: string;
  /** 模型给的参数，通常是 JSON 字符串——可能非法，必须容错 */
  arguments: string;
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  /** role=assistant 发起工具调用时 */
  toolCalls?: LlmToolCall[];
  /** role=tool 时对应哪个调用 */
  toolCallId?: string;
  name?: string;
}

/** 喂给模型的工具声明（OpenAI function-calling 格式） */
export interface LlmToolSchema {
  type: "function";
  function: { name: string; description: string; parameters: unknown };
}

export interface LlmResult {
  content?: string;
  toolCalls?: LlmToolCall[];
}

/** 模型接口：测试期可用假实现，上线时接薄 Node 层 */
export type Llm = (messages: LlmMessage[], tools: LlmToolSchema[]) => Promise<LlmResult>;
