import type { BenchTask, BenchToolTraceEntry, BenchUsageTurn } from "../types";
import {
  BENCH_SYSTEM_PROMPT,
  type BenchLlm,
  type BenchLlmMessage,
  type BenchLlmToolSchema,
  type UsageMeter,
} from "./model-contract";

export interface BenchToolResult {
  text: string;
  errorCode?: string;
}

export interface BenchModelTool {
  schema: BenchLlmToolSchema;
  execute(input: Record<string, unknown>): Promise<BenchToolResult | string>;
}

export interface BenchModelRunOptions {
  task: BenchTask;
  llm: BenchLlm;
  tools: readonly BenchModelTool[];
  maxTurns: number;
  maxToolResultChars: number;
  systemPrompt?: string;
  usage?: UsageMeter;
}

export type BenchStopReason = "final" | "max-turns" | "model-error" | "empty-answer";

export interface BenchModelRunResult {
  answer: string;
  steps: number;
  modelTurns: number;
  toolOutputs: string[];
  trace: BenchToolTraceEntry[];
  usageTurns: BenchUsageTurn[];
  errorCodes: string[];
  stopReason: BenchStopReason;
  error: string;
}

function clip(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n…（工具结果已截断，原长 ${text.length} 字符）`;
}

function parseArguments(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`工具参数不是合法 JSON：${raw.slice(0, 200)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("工具参数必须是 JSON 对象");
  }
  return parsed as Record<string, unknown>;
}

/** 轨迹里的参数只留够诊断的长度；绝不把完整工具结果或大段页面文本复制进记录。 */
function traceValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "…";
  if (typeof value === "string") return value.length > 200 ? `${value.slice(0, 200)}…` : value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => traceValue(item, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .slice(0, 30)
        .map(([key, item]) => [key, traceValue(item, depth + 1)]),
    );
  }
  return value;
}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

function contextComposition(
  messages: readonly BenchLlmMessage[],
  schemas: readonly BenchLlmToolSchema[],
): BenchUsageTurn["contextChars"] {
  const composition = { system: 0, user: 0, assistant: 0, tool: 0, toolSchemas: 0 };
  for (const message of messages) {
    if (message.role === "system") composition.system += message.content.length;
    else if (message.role === "user") composition.user += message.content.length;
    else if (message.role === "assistant") composition.assistant += message.content.length;
    else composition.tool += message.content.length;
  }
  composition.toolSchemas = JSON.stringify(schemas).length;
  return composition;
}

/**
 * 两个 arm 共用的工具循环。
 *
 * 它只做模型协议这一件事：调用模型、按顺序执行 tool_calls、把每一条结果回填。
 * Surface 与 DOM 的差异全部留在各自的 tool executor 里，因此两组的轮数、截断和
 * 失败回填口径一致。
 */
export async function runBenchModelTask(options: BenchModelRunOptions): Promise<BenchModelRunResult> {
  const messages: BenchLlmMessage[] = [
    { role: "system", content: options.systemPrompt ?? BENCH_SYSTEM_PROMPT },
    { role: "user", content: options.task.input },
  ];
  const schemas = options.tools.map((tool) => tool.schema);
  const toolMap = new Map(options.tools.map((tool) => [tool.schema.function.name, tool]));
  const toolOutputs: string[] = [];
  const trace: BenchToolTraceEntry[] = [];
  const usageTurns: BenchUsageTurn[] = [];
  const errorCodes: string[] = [];
  let steps = 0;
  let modelTurns = 0;
  let lastContent = "";
  let stopReason: BenchStopReason = "max-turns";
  let error = "";

  for (let turn = 0; turn < options.maxTurns; turn += 1) {
    modelTurns += 1;
    const beforeUsage = options.usage?.snapshot() ?? { input: 0, output: 0, total: 0 };
    const contextChars = contextComposition(messages, schemas);
    let result;
    try {
      result = await options.llm(messages, schemas);
    } catch (failure) {
      stopReason = "model-error";
      error = errorMessage(failure);
      break;
    }
    const afterUsage = options.usage?.snapshot() ?? { input: 0, output: 0, total: 0 };
    usageTurns.push({
      turn: modelTurns,
      input: afterUsage.input - beforeUsage.input,
      output: afterUsage.output - beforeUsage.output,
      total: afterUsage.total - beforeUsage.total,
      contextChars,
    });

    const content = result.content ?? "";
    lastContent = content.trim();
    const calls = result.toolCalls ?? [];
    const assistant: BenchLlmMessage = {
      role: "assistant",
      content,
      ...(calls.length > 0 ? { toolCalls: calls } : {}),
    };
    messages.push(assistant);

    if (calls.length === 0) {
      if (lastContent) {
        stopReason = "final";
      } else {
        stopReason = "empty-answer";
        error = "模型没有给出最终回答";
      }
      break;
    }

    for (const call of calls) {
      steps += 1;
      const tool = toolMap.get(call.name);
      let parsedArgs: Record<string, unknown> | null = null;
      let parseError: unknown = null;
      try {
        parsedArgs = parseArguments(call.arguments);
      } catch (failure) {
        parseError = failure;
      }
      let output: BenchToolResult;
      if (!tool) {
        output = { text: `UNKNOWN_TOOL: 没有名为 ${call.name} 的工具`, errorCode: "UNKNOWN_TOOL" };
      } else if (parseError) {
        output = { text: `TOOL_ERROR: ${errorMessage(parseError)}`, errorCode: "TOOL_ERROR" };
      } else {
        try {
          const raw = await tool.execute(parsedArgs ?? {});
          output = typeof raw === "string" ? { text: raw } : raw;
        } catch (failure) {
          output = { text: `TOOL_ERROR: ${errorMessage(failure)}`, errorCode: "TOOL_ERROR" };
        }
      }

      if (output.errorCode) errorCodes.push(output.errorCode);
      const text = clip(output.text, options.maxToolResultChars);
      toolOutputs.push(text);
      trace.push({
        step: steps,
        tool: call.name,
        args: traceValue(parsedArgs ?? { raw: call.arguments.slice(0, 200) }) as Record<string, unknown>,
        result: text.length > 240 ? `${text.slice(0, 240)}…` : text,
        ...(output.errorCode ? { errorCode: output.errorCode } : {}),
      });
      messages.push({
        role: "tool",
        toolCallId: call.id,
        content: text,
      });
    }
  }

  if (stopReason === "max-turns") {
    error = `达到最大模型轮数 ${options.maxTurns}`;
  }

  return {
    answer: lastContent,
    steps,
    modelTurns,
    toolOutputs,
    trace,
    usageTurns,
    errorCodes,
    stopReason,
    error,
  };
}
