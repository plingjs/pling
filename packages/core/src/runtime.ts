import { ActionError, type ExecResult } from "./errors";
import { createExecutor } from "./executor";
import type { Llm, LlmMessage } from "./llm";
import type { Policy } from "./policy";
import type { Registry, Snapshot } from "./registry";

/**
 * 简单版循环：够跑通「单轮 + 几步工具调用」，没有上下文分层 / 钩子 / 确认通道。
 * 生产用 `@pageelf/agent` 的 `createAgentLoop`（同一套执行流水线，编排更完整）。
 */
export const DEFAULT_MAX_TURNS = 10;
export const DEFAULT_LOOP_THRESHOLD = 3;
export const DEFAULT_ERROR_BUDGET = 4;

const DEFAULT_SYSTEM_PROMPT =
  "你是页面操作助手。只能用已声明的动作来操作用户界面；" +
  "先理解当前页面能做什么，再决定调用哪个动作。不要臆造不存在的动作。";

export interface RuntimeEvent {
  type: "model" | "action" | "final";
  id?: string;
  args?: Record<string, unknown>;
  result?: ExecResult;
}

export interface RuntimeOptions {
  registry: Registry;
  policy: Policy;
  llm: Llm;
  systemPrompt?: string;
  /** 观察：动作执行后刷新世界（如路由跳转后等待） */
  observe?: (id: string, args: Record<string, unknown>) => void | Promise<void>;
  maxTurns?: number;
  loopThreshold?: number;
  errorBudget?: number;
  onEvent?: (event: RuntimeEvent) => void;
}

export interface Runtime {
  /** 执行单个动作（§6 流水线），永不抛异常，返回结构化结果 */
  execute(id: string, argsJson?: string): Promise<ExecResult>;
  /** tool-calling 循环，直到模型给出最终回答 */
  run(userInput: string): Promise<string>;
  snapshot(): Snapshot;
}

export function createRuntime(options: RuntimeOptions): Runtime {
  const {
    registry,
    policy,
    llm,
    systemPrompt = DEFAULT_SYSTEM_PROMPT,
    observe,
    maxTurns = DEFAULT_MAX_TURNS,
    loopThreshold = DEFAULT_LOOP_THRESHOLD,
    errorBudget = DEFAULT_ERROR_BUDGET,
    onEvent,
  } = options;

  function renderContext(): string {
    const snapshot = registry.snapshot();
    const list = snapshot.actions.length
      ? snapshot.actions
          .map((a) => `- ${a.id}（${a.primitive}/${a.kind}）${a.description}`)
          .join("\n")
      : "（当前页面没有已声明的动作）";

    // 区域裁剪后，模型必须知道「还有内容没展示」以及「怎么把它找出来」
    const clipped = snapshot.scopes.filter((scope) => scope.hasMore);
    const regions = clipped.length
      ? clipped
          .map((scope) => {
            const explore = scope.explore.length ? `可调 ${scope.explore.join(" / ")}` : "暂无可用的探索动作";
            return `- 「${scope.label ?? scope.id}」(${scope.id})：可见 ${scope.visible} / 共 ${scope.total}，还有 ${
              scope.total - scope.visible
            } 项未展示；${explore}`;
          })
          .join("\n")
      : "（当前可见内容已全部展示）";

    return (
      `\n\n## 当前页面可执行的动作\n${list}` +
      `\n\n## 有内容未展示的区域\n${regions}` +
      `\n\n若目标任务不在上面，先调用探索动作把内容带进可见区，再重新查看动作列表。` +
      `\n\n## 当前页面状态\n${JSON.stringify(snapshot.state)}`
    );
  }

  const executor = createExecutor({ registry, policy, observe });
  const execute = (id: string, argsJson?: string): Promise<ExecResult> => executor.execute(id, argsJson);

  async function run(userInput: string): Promise<string> {
    const messages: LlmMessage[] = [{ role: "user", content: userInput }];
    /**
     * 防失控：只拦「原地打转」，不拦「天生要重复的流程」（语义与 `@pageelf/agent` 的循环一致）。
     *
     * - 批内重复：同一次响应里把同一个调用发了多遍 —— 模型看不到第一条的结果，基本是幻觉；
     *   只执行第一条（也不计错：它本来不会产生第二次副作用）。
     * - 跨轮连续重复：中间做了别的事就重新计数。「填内容 → 提交」要重复提交；
     *   只有连着 `loopThreshold` 次同样的调用、中间什么都没做，才算打转。
     */
    let batch = new Set<string>();
    let lastSignature: string | null = null;
    let streak = 0;
    let errors = 0;

    for (let turn = 0; turn < maxTurns; turn++) {
      const result = await llm(
        [{ role: "system", content: systemPrompt + renderContext() }, ...messages],
        registry.toolSchemas(),
      );
      onEvent?.({ type: "model" });

      if (!result.toolCalls || result.toolCalls.length === 0) {
        onEvent?.({ type: "final" });
        return result.content ?? "";
      }

      messages.push({ role: "assistant", content: result.content ?? "", toolCalls: result.toolCalls });

      batch = new Set<string>();
      for (const call of result.toolCalls) {
        const signature = `${call.name}|${call.arguments}`;
        let out: ExecResult;

        if (batch.has(signature)) {
          out = new ActionError("LOOP_DETECTED", `同一批里重复调用，已跳过: ${call.name}`).toResult();
        } else {
          batch.add(signature);
          streak = signature === lastSignature ? streak + 1 : 1;
          lastSignature = signature;
          out =
            streak >= loopThreshold
              ? new ActionError(
                  "LOOP_DETECTED",
                  `连续 ${streak} 次用完全相同的参数调用 ${call.name}，判定为原地打转`,
                ).toResult()
              : await execute(call.name, call.arguments);
        }

        if ("error" in out) errors += 1;
        messages.push({ role: "tool", content: JSON.stringify(out), toolCallId: call.id, name: call.name });
        onEvent?.({ type: "action", id: call.name, args: safeParse(call.arguments), result: out });
      }

      if (errors >= errorBudget) {
        messages.push({
          role: "user",
          content: "连续失败过多。请基于当前信息直接给出最终回答，不要再调用动作。",
        });
      }
    }

    return "（已达到最大轮数，任务未在限定步数内完成）";
  }

  return {
    execute,
    run,
    snapshot: () => registry.snapshot(),
  };
}

function safeParse(json: string): Record<string, unknown> {
  try {
    return json ? (JSON.parse(json) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
