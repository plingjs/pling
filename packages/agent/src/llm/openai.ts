import type { Llm, LlmCallOptions, LlmMessage, LlmResult, LlmToolSchema } from "@pageelf/core";
import { errorFromStatus, LlmError } from "../retry";

/**
 * 真模型适配器：任何 **OpenAI 兼容**的 `/chat/completions` 接口。
 *
 * 为什么是「兼容」而不是「OpenAI」：国内外的第三方服务（DeepSeek、Moonshot、Qwen、
 * 各家自建网关、以及上线的薄 Node 层）基本都实现了这套格式，一个适配器就够了。
 *
 * 职责边界：只负责「把我的消息格式翻译成 HTTP 请求、再把响应翻译回来」。
 * 重试 / 熔断 / 观测在 `createLlmChain` 里叠加，循环那边看到的仍然只是一个函数。
 *
 * 密钥不进代码：配置从 `.env.local` 之类的环境变量读，见案例 012 的 `agent.config.ts`。
 */
export interface OpenAiLlmConfig {
  /** 接口根地址，例：`https://api.openai.com/v1`、`/llm/v1`（走本地代理绕开 CORS） */
  baseUrl: string;
  model: string;
  apiKey?: string;
  temperature?: number;
  maxTokens?: number;
  /** 额外请求头（自定义网关常用） */
  headers?: Record<string, string>;
  /** 合并进请求体的额外字段（各家兼容接口的私有参数） */
  extraBody?: Record<string, unknown>;
  /** 注入传输层：测试用假 fetch，上线可换成薄 Node 层的封装 */
  fetch?: typeof fetch;
  /**
   * 单次请求超时（毫秒），默认 60000；传 0 关闭。
   * 流式时它是**空闲**超时：每收到一段就重新计时，所以长回答不会被总时长掐断。
   */
  timeoutMs?: number;
  /** 允许流式（调用方给了 `onDelta` 时）。有些网关不支持 SSE，设 `false` 强制走整体返回 */
  stream?: boolean;
}

interface OpenAiToolCall {
  index?: number;
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
}

interface OpenAiChoice {
  message?: { content?: string | null; tool_calls?: OpenAiToolCall[] };
  delta?: { content?: string | null; tool_calls?: OpenAiToolCall[] };
}

interface OpenAiPayload {
  choices?: OpenAiChoice[];
  error?: { message?: string };
}

/** 内部消息 → OpenAI 消息。注意 assistant 带工具调用时 content 必须允许为 null。 */
export function toOpenAiMessages(messages: readonly LlmMessage[]): unknown[] {
  return messages.map((message) => {
    if (message.role === "tool") {
      return { role: "tool", tool_call_id: message.toolCallId ?? "", content: message.content };
    }
    if (message.role === "assistant" && (message.toolCalls?.length ?? 0) > 0) {
      return {
        role: "assistant",
        content: message.content === "" ? null : message.content,
        tool_calls: message.toolCalls!.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: call.arguments },
        })),
      };
    }
    return { role: message.role, content: message.content };
  });
}

async function readBody(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return "(无法读取响应体)";
  }
}

export function createOpenAiLlm(config: OpenAiLlmConfig): Llm {
  const doFetch = config.fetch ?? globalThis.fetch;
  if (typeof doFetch !== "function") {
    throw new Error("createOpenAiLlm: 当前环境没有 fetch，请通过 config.fetch 注入");
  }
  const endpoint = `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const timeoutMs = config.timeoutMs ?? 60_000;

  return async (
    messages: readonly LlmMessage[],
    tools: readonly LlmToolSchema[],
    callOptions: LlmCallOptions = {},
  ): Promise<LlmResult> => {
    const external = callOptions.signal;
    if (external?.aborted) throw new LlmError("已取消", { aborted: true });

    const controller = new AbortController();
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    /** 起表 / 续表：流式时每收到一段就重置，超时只对「一直没动静」生效 */
    const arm = (): void => {
      if (timeoutMs <= 0) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    };
    const onExternalAbort = (): void => controller.abort();
    external?.addEventListener("abort", onExternalAbort, { once: true });
    arm();

    const wantStream = config.stream !== false && typeof callOptions.onDelta === "function";
    const body: Record<string, unknown> = {
      model: config.model,
      messages: toOpenAiMessages(messages),
      ...(config.temperature === undefined ? {} : { temperature: config.temperature }),
      ...(config.maxTokens === undefined ? {} : { max_tokens: config.maxTokens }),
      ...(tools.length > 0 ? { tools, tool_choice: "auto" } : {}),
      ...(wantStream ? { stream: true } : {}),
      ...config.extraBody,
    };

    try {
      const response = await doFetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
          ...config.headers,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) throw errorFromStatus(response.status, await readBody(response));
      return wantStream ? await readStream(response, callOptions.onDelta!, arm) : await readJson(response);
    } catch (error) {
      // 区分三种失败：用户取消（不重试、不算故障）/ 超时（可重试）/ 其他网络层失败（可重试）
      if (external?.aborted) throw new LlmError("已取消", { aborted: true, cause: error });
      if (timedOut) throw new LlmError(`模型请求超时（${timeoutMs}ms）`, { retryable: true, cause: error });
      if (error instanceof LlmError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new LlmError(`模型请求失败: ${message}`, { retryable: true, cause: error });
    } finally {
      if (timer) clearTimeout(timer);
      external?.removeEventListener("abort", onExternalAbort);
    }
  };
}

async function readJson(response: Response): Promise<LlmResult> {
  let payload: OpenAiPayload;
  try {
    payload = (await response.json()) as OpenAiPayload;
  } catch (error) {
    throw new LlmError("模型返回的不是合法 JSON", { retryable: true, cause: error });
  }

  const message = payload.choices?.[0]?.message;
  if (!message) {
    const detail = payload.error?.message ?? JSON.stringify(payload).slice(0, 300);
    throw new LlmError(`模型返回里没有 choices[0].message: ${detail}`, { retryable: false });
  }

  const toolCalls = (message.tool_calls ?? []).map((call, index) => ({
    id: call.id ?? `call_${index}`,
    name: call.function?.name ?? "",
    arguments: call.function?.arguments ?? "{}",
  }));

  return {
    content: message.content ?? "",
    ...(toolCalls.length > 0 ? { toolCalls } : {}),
  };
}

/**
 * 读 SSE 流。
 *
 * 三条实测出来的注意点：
 *   1. 按 `\n` 切、把最后一段留回缓冲 —— 网络分片不保证按行边界，直接解析半行会炸；
 *   2. 工具调用的 `arguments` 是**跨块拼接**的，`id` / `name` 只在第一块里给全；
 *   3. 出错时要 `cancel()` 掉 reader，否则连接挂着不放。
 */
async function readStream(response: Response, onDelta: (text: string) => void, arm: () => void): Promise<LlmResult> {
  const stream = response.body;
  if (!stream) return readJson(response); // 环境或网关没给流：退回整体解析

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const calls = new Map<number, { id: string; name: string; arguments: string }>();
  let content = "";
  let buffer = "";

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      arm();
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        // 空行、`event:`、`: keep-alive` 之类的注释行都不是数据
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === "[DONE]") continue;

        let payload: OpenAiPayload;
        try {
          payload = JSON.parse(data) as OpenAiPayload;
        } catch (error) {
          throw new LlmError(`流式响应里有一段不是合法 JSON: ${data.slice(0, 120)}`, { retryable: false, cause: error });
        }
        if (payload.error) {
          throw new LlmError(`流式响应返回错误: ${payload.error.message ?? "(无描述)"}`, { retryable: false });
        }

        const delta = payload.choices?.[0]?.delta;
        if (!delta) continue;
        if (delta.content) {
          content += delta.content;
          onDelta(delta.content);
        }
        for (const part of delta.tool_calls ?? []) {
          const index = part.index ?? 0;
          const accumulated = calls.get(index) ?? { id: part.id ?? `call_${index}`, name: "", arguments: "" };
          if (part.id) accumulated.id = part.id;
          if (part.function?.name) accumulated.name = part.function.name;
          if (part.function?.arguments) accumulated.arguments += part.function.arguments;
          calls.set(index, accumulated);
        }
      }
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }

  const toolCalls = [...calls.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, call]) => ({ ...call, arguments: call.arguments || "{}" }));

  return { content, ...(toolCalls.length > 0 ? { toolCalls } : {}) };
}
