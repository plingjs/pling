import type { Llm, LlmCallOptions, LlmMessage } from "@pageelf/core";
import { countTokens, estimateTokens } from "./tokens";

/**
 * 三层上下文：`system`（永不压缩） / `summary`（已压缩的旧历史） / `recent`（近期原文）。
 *
 * 不是等溢出才处理，而是到水位线（默认 80%）就提前压缩 —— 溢出那一刻已经来不及了。
 * 摘要要保留「目标、已确认的决策、关键事实、未完成事项」，丢掉过程性的啰嗦。
 */

export const MAX_TOOL_RESULT_TOKENS = 1000;

/** 超大结果保留头尾，中间省略 —— 模型需要的是「结果大概长什么样」，不是全部字节 */
export function truncateToolResult(text: string, maxTokens = MAX_TOOL_RESULT_TOKENS): string {
  const total = estimateTokens(text);
  if (total <= maxTokens) return text;

  // 关键：字符 / token 的比重要按内容算 —— 中文 1 字符 ≈ 1 token，英文 4 字符 ≈ 1 token。
  // 固定用 4 会让中文页面的「截断后」仍有 4 倍预算，等于没截。
  const charsPerToken = text.length / Math.max(1, total);
  const halfTokens = Math.floor(maxTokens / 2);
  const headChars = Math.floor(halfTokens * charsPerToken);
  const tailChars = headChars;
  const head = text.slice(0, headChars);
  const tail = text.slice(-tailChars);
  return `${head}\n...[中间 ${text.length - headChars - tailChars} 字符已截断]...\n${tail}`;
}

export interface HistoryOptions {
  /** 总预算（context window） */
  maxTokens?: number;
  /** 给模型输出预留的 token */
  reserveForOutput?: number;
  /** 达到可用预算的多少比例触发压缩，默认 0.8 */
  compactRatio?: number;
  /** 压缩时保留最近多少条原文，默认 6 */
  keepRecent?: number;
  /** 单条工具结果的 token 上限 */
  maxToolResultTokens?: number;
}

const SUMMARIZE_SYSTEM = [
  "你把一段对话历史压缩成摘要，供后续对话继续使用。",
  "必须保留：用户的目标与约束、已确认的决策、关键事实与数据、未完成的事项、用户的偏好与纠正。",
  "必须丢弃：过程性的寒暄、重复表述、已解决且不再相关的细节。",
  "只输出摘要正文，不要任何前缀。",
].join("\n");

export class History {
  private system: LlmMessage[] = [];
  private summaryText = "";
  private readonly messages: LlmMessage[] = [];
  private readonly maxTokens: number;
  private readonly compactThreshold: number;
  private readonly keepRecent: number;
  readonly maxToolResultTokens: number;

  constructor(options: HistoryOptions = {}) {
    const { maxTokens = 8192, reserveForOutput = 1024, compactRatio = 0.8, keepRecent = 6 } = options;
    this.maxTokens = maxTokens;
    this.compactThreshold = Math.floor((maxTokens - reserveForOutput) * compactRatio);
    this.keepRecent = keepRecent;
    this.maxToolResultTokens = options.maxToolResultTokens ?? MAX_TOOL_RESULT_TOKENS;
  }

  setSystem(messages: LlmMessage[]): void {
    this.system = messages;
  }

  append(message: LlmMessage): void {
    this.messages.push(message);
  }

  /** 组装发给模型的消息。`system` 每轮重建（页面快照在变），所以允许覆盖。 */
  build(system?: LlmMessage[]): LlmMessage[] {
    const parts = [...(system ?? this.system)];
    if (this.summaryText) parts.push({ role: "user", content: `[对话历史摘要]\n${this.summaryText}` });
    parts.push(...this.messages);
    return parts;
  }

  get recent(): readonly LlmMessage[] {
    return this.messages;
  }

  get summary(): string {
    return this.summaryText;
  }

  get budget(): number {
    return this.maxTokens;
  }

  totalTokens(): number {
    return countTokens(this.build());
  }

  needsCompaction(): boolean {
    return this.totalTokens() > this.compactThreshold;
  }

  clear(): void {
    this.messages.length = 0;
    this.summaryText = "";
  }

  /** `options` 会透给模型（取消信号）——用户取消时，压缩到一半的这次调用也该停 */
  async compact(llm: Llm, options?: LlmCallOptions): Promise<void> {
    if (this.messages.length <= this.keepRecent) return;

    let split = this.messages.length - this.keepRecent;
    // 切点不能落在 role="tool" 上：否则 assistant(toolCalls) 进了摘要、tool 结果留在 recent，
    // 配对断裂 → 下一次请求被服务端 400 拒绝。
    while (split > 0 && this.messages[split]?.role === "tool") split -= 1;
    if (split <= 0) return;

    const toSummarize = this.messages.slice(0, split);
    const remaining = this.messages.slice(split);

    const response = await llm(
      [
        { role: "system", content: SUMMARIZE_SYSTEM },
        { role: "user", content: `请压缩以下对话历史：\n\n${JSON.stringify(toSummarize)}` },
      ],
      [],
      options,
    );

    const merged = [this.summaryText, (response.content ?? "").trim()].filter(Boolean).join("\n\n");
    this.summaryText = merged;
    this.messages.length = 0;
    this.messages.push(...remaining);
  }
}

export function createHistory(options?: HistoryOptions): History {
  return new History(options);
}
