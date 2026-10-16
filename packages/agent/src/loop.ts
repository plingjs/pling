import {
  createPolicy,
  createExecutor,
  type ExecResult,
  type Llm,
  type LlmMessage,
  type LlmResult,
  type Policy,
  type Registry,
  type Snapshot,
} from "@pageelf/core";
import { History, truncateToolResult, type HistoryOptions } from "./history";
import { HookRegistry } from "./hooks";
import {
  DEFAULT_CHAT_SYSTEM_PROMPT,
  DEFAULT_SYSTEM_PROMPT,
  listActionIds,
  renderPageContext,
  type ContextOptions,
} from "./prompt";
import { buildProtocol, toolNameOf, type ToolProtocol } from "./protocol";
import { isAborted } from "./retry";
import { Telemetry } from "./telemetry";
import type { SessionEvent, SessionEventListener } from "./types";

export const DEFAULT_MAX_TURNS = 10;
export const DEFAULT_LOOP_THRESHOLD = 3;
export const DEFAULT_ERROR_BUDGET = 4;
export const DEFAULT_MAX_NUDGES = 2;

/** 没有页面时的空快照：循环的其余部分（协议、错误提示）不用为「无页面」写特例 */
const EMPTY_SNAPSHOT: Snapshot = {
  actions: [],
  records: [],
  recordsTotal: 0,
  state: {},
  stateViews: [],
  total: 0,
  unavailable: [],
  unavailableTotal: 0,
  scopes: [],
};

const NUDGE = "请直接给出最终回答，不要再调用动作。";
const MAX_TURNS_NOTICE = "（已达到最大轮数，任务未在限定步数内完成）";

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export interface LoopOptions {
  /**
   * 页面注册表。**不传就是纯聊天**：不组装页面上下文、不注入动作、也不等页面落定。
   * 这是同一套循环的两种用法 —— 聊天的那些能力（历史压缩、重试、事件流）完全复用。
   */
  registry?: Registry;
  /**
   * 权限策略。不给默认 `createPolicy(null)`（fail-closed：没有确认通道就一律拒绝），
   * 所以「不小心忘了传」不会变成「悄悄放行」。
   */
  policy?: Policy;
  llm: Llm;
  systemPrompt?: string;
  context?: ContextOptions;
  history?: HistoryOptions;
  hooks?: HookRegistry;
  telemetry?: Telemetry;
  maxTurns?: number;
  /** 同一个「工具名 + 参数」重复多少次算死循环 */
  loopThreshold?: number;
  /** 累计多少次动作失败后，催模型直接回答 */
  errorBudget?: number;
  /** 模型连续空回复几次后放弃 */
  maxNudges?: number;
  /**
   * 每轮取快照前调用，等页面「落定」（默认一轮宏任务 + 一帧）。测试里传 `async () => {}` 关掉。
   * 见 `defaultSettle` 的注释：这是浏览器实测出来的竞态。
   */
  settle?: () => Promise<void>;
  /**
   * 两次动作之间至少隔多久（毫秒，默认 0 = 不等）—— 「人性化延迟」。
   *
   * 步 = **一次动作调用**。跨轮之间本来就有模型往返的延迟，但**同一批**里的动作
   * （一次模型响应里的多个调用）只隔了一帧 —— 弹窗会「唰」地开完又关，人根本看不清
   * （015 的真实反馈）。这里补上那点「别快得不像人」的时间。
   *
   * 本次 run 的第一个动作**不等**：点了按钮立刻有反应，否则会觉得「没点动」。
   */
  minActionIntervalMs?: number;
  /** 睡眠实现（测试注入假实现，避免真的等） */
  sleep?: (ms: number) => Promise<void>;
  /** 返回 true 表示请求取消（在下一个安全点退出）。要打断**在飞**的请求用 `loop.abort()` */
  shouldStop?: () => boolean;
  observe?: (id: string, args: Record<string, unknown>) => void | Promise<void>;
  onEvent?: SessionEventListener;
  now?: () => number;
}

export interface AgentLoop {
  run(input: string): Promise<string>;
  reset(): void;
  /**
   * 立刻打断：正在飞的那次模型调用会被中止（AbortSignal 一路透到 fetch），
   * 循环在下一个安全点退出。下一次 `run()` 重新开始（和 `session.send()` 的语义一致）。
   */
  abort(): void;
  readonly history: History;
  readonly hooks: HookRegistry;
  readonly telemetry: Telemetry;
}

/**
 * 让页面落定：执行完动作后，DOM 才刚要被改，快照不能在**同一个 tick** 里重建。
 *
 * 浏览器实测（009 案例）：模型先搜索、再操作搜出来的那一行时，
 * 上一版实现会在「Vue 还没重渲染」时取快照 —— 新行根本不在 DOM 里，
 * 于是动作被判成 `ACTION_NOT_FOUND`。
 *
 * 现在只需要保证「DOM 更新已经落地」：
 *   - Vue 的更新在微任务里 flush → 让出一轮宏任务就够；
 *   - 再等一帧，给浏览器做布局（可见性现在是几何判定，读的就是布局结果）。
 *
 * 可见性本身不再依赖异步观察者回调（见 `@pageelf/vue` 的 `scope.ts`），
 * 所以这里不是「等观察器」，只是「等渲染」。
 */
export async function defaultSettle(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  const raf = (globalThis as { requestAnimationFrame?: (callback: () => void) => number }).requestAnimationFrame;
  if (typeof raf === "function") await new Promise<void>((resolve) => raf(() => resolve()));
}

export function createAgentLoop(options: LoopOptions): AgentLoop {
  const {
    registry,
    policy,
    llm,
    systemPrompt = registry ? DEFAULT_SYSTEM_PROMPT : DEFAULT_CHAT_SYSTEM_PROMPT,
    context,
    maxTurns = DEFAULT_MAX_TURNS,
    loopThreshold = DEFAULT_LOOP_THRESHOLD,
    errorBudget = DEFAULT_ERROR_BUDGET,
    maxNudges = DEFAULT_MAX_NUDGES,
    settle = defaultSettle,
    minActionIntervalMs = 0,
    sleep = defaultSleep,
    shouldStop,
    observe,
    onEvent,
    now = () => Date.now(),
  } = options;

  const hooks = options.hooks ?? new HookRegistry();
  const telemetry = options.telemetry ?? new Telemetry({ now });
  const history = new History(options.history);
  const executor = registry ? createExecutor({ registry, policy: policy ?? createPolicy(null), observe }) : null;
  /** 跨轮累积的 name → id：页面变了以后，用旧名字调用时能给出更好的错误 */
  const knownNames = new Map<string, string>();
  let running = false;
  let aborted = false;
  /** 本次 run 的取消信号：`abort()` 时中止正在飞的模型调用 */
  let controller: AbortController | null = null;

  /** 该停了吗：外部要求（shouldStop）或本实例被 abort() */
  const stopped = (): boolean => aborted || (shouldStop?.() ?? false);

  /**
   * 「人性化延迟」的状态：上一次动作**结束**的时刻（本次 run 内）。
   * `null` = 这次 run 还没做过动作 —— 第一个动作不等，点了立刻有反应。
   */
  let lastActionAt: number | null = null;

  /**
   * 等够最小间隔再执行下一个动作。
   * 取消（`abort()`）时立刻放行：用户都说停了，没必要再等完这点时间。
   */
  async function pace(signal: AbortSignal): Promise<void> {
    if (minActionIntervalMs <= 0 || lastActionAt === null) return;
    const wait = lastActionAt + minActionIntervalMs - now();
    if (wait <= 0) return;
    await Promise.race([
      sleep(wait),
      new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true })),
    ]);
  }

  const emit = (event: SessionEvent): void => {
    onEvent?.(event);
  };

  interface CallState {
    errors: number;
    budgetNotified: boolean;
    /** 当前这一批（一次模型响应）里已经执行过的签名：批内完全重复不再执行 */
    batch: Set<string>;
    /** 上一次执行的签名 + 连续次数：跨轮只统计「中间没做别的事」的连续重复 */
    lastSignature: string | null;
    streak: number;
  }

  async function performCall(
    call: { id: string; name: string; arguments: string },
    turn: number,
    snapshot: Snapshot,
    protocol: ToolProtocol,
    state: CallState,
  ): Promise<ExecResult> {
    const args = safeParse(call.arguments);
    let id = protocol.nameToId.get(call.name) ?? knownNames.get(call.name);
    /** 错误提示 / 可用清单用哪份快照：解析过程中可能被换成更新的一份 */
    let current = snapshot;

    // 本轮开头的快照里没有这个名字 —— 多半不是「模型臆造 id」，而是
    // **上一步动作生效后它才出现**（最常见的连续操作：先把内容填进输入框，
    // 「提交」才从 disabled 变成可用）。这时先把页面落定，再拿一份新快照重新解析；
    // 还是解析不出来，才按「未知动作」如实报错。
    //
    // 只接受 name 的「正统归属」（`toolNameOf(id) === name`）：别名是去重临时产物，
    // 换一份快照后可能落到另一个动作上 —— 宁可报错，也不能点错东西。
    if (!id && registry) {
      await settle();
      const live = registry.snapshot();
      const liveProtocol = buildProtocol(live.actions);
      const found = liveProtocol.nameToId.get(call.name);
      if (found && toolNameOf(found) === call.name) {
        id = found;
        current = live;
        for (const [name, actionId] of liveProtocol.nameToId) knownNames.set(name, actionId);
      }
    }

    // ── 防失控：只拦「原地打转」，不拦「天生要重复的流程」──
    //
    // 这里踩过坑：原来按「同一个名字+参数在这次 run 里出现过几次」判死循环，
    // 于是「填一条 → 提交」重复三次就被误伤（`composer_submit{}` 的参数永远是空对象），
    // 而且一判就把本轮剩下的调用**全部**跳过，任务停在半路（浏览器实测）。
    //
    // 现在的语义分两种：
    //   ① 批内重复：模型在**同一次响应**里把同一个调用发了多遍 —— 它看不到第一条的结果，
    //      重复基本是幻觉/笔误；对 kind: danger 的动作更是「连点确认」的事故来源。
    //      只执行第一条，其余跳过（不真执行，也不计错 —— 它本来就不会产生第二次副作用）。
    //   ② 跨轮连续重复：中间做了别的事就重新计数。「填内容 → 提交 → 填内容 → 提交」
    //      天生要重复提交；只有连着三次同样的调用、中间什么都没做，才算原地打转。
    const signature = `${call.name}|${call.arguments}`;

    if (state.batch.has(signature)) {
      const message =
        `同一个动作在同一批里重复调用，已跳过：${call.name}（参数完全相同）。` +
        `真想再做一次，请等看到这次结果后再单独调用；要批量做多件事，请每次换不同的参数。`;
      return { error: { code: "LOOP_DETECTED", message } };
    }
    state.batch.add(signature);

    const streak = signature === state.lastSignature ? state.streak + 1 : 1;
    state.lastSignature = signature;
    state.streak = streak;

    if (streak >= loopThreshold) {
      const message =
        `连续 ${streak} 次用完全相同的参数调用 ${call.name}，中间没有做别的事，判定为原地打转。` +
        `请换一种做法，或直接给出最终回答。`;
      emit({ type: "notice", text: message });
      state.errors += 1;
      return { error: { code: "LOOP_DETECTED", message } };
    }

    if (!id || !executor) {
      // 没传 registry（纯聊天）时不会有动作；真发生也走同一条「可行动」的错误路径。
      //
      // 注意「上一轮见过、这一轮不可用」的动作**不走这里**：它在 knownNames 里，
      // 会被解析出 id，于是走执行流水线，由 core 报 ACTION_UNAVAILABLE + 原因（见 executor.ts）。
      const message = registry
        ? `未知动作: ${call.name}。它不在当前页面的动作列表里。当前可用动作：${listActionIds(current)}`
        : `这个会话没有页面能力（纯聊天），不能调用动作 ${call.name}。请直接用文字回答。`;
      const result: ExecResult = { error: { code: "ACTION_NOT_FOUND", message } };
      state.errors += 1;
      // 记一条：模型猜 id 的频率是提示工程质量的核心指标
      telemetry.toolCall({ id: call.name, tool: call.name, status: "unknown", durationMs: 0 });
      // 也要发事件：否则面板与业务审计里这一步是**静默**的（浏览器实测发现的问题），
      // 用户只会看到「模型说了句话但什么都没发生」。这里不发 tool_call（动作并不存在），只发结果。
      emit({ type: "tool_result", id: call.name, tool: call.name, result });
      return result;
    }

    const startedAt = now();
    emit({ type: "tool_call", id, tool: call.name, args });

    const pre = await hooks.firePreToolUse({ id, tool: call.name, args, turn });
    if (pre.blocked) {
      const reason = pre.reason ?? "被钩子拦截";
      emit({ type: "blocked", id, tool: call.name, reason });
      telemetry.toolCall({ id, tool: call.name, status: "blocked", durationMs: now() - startedAt });
      state.errors += 1;
      return { error: { code: "HOOK_BLOCKED", message: `动作 ${id} 被拦截: ${reason}` } };
    }

    // 「人性化延迟」：同一批里的第二个动作不要贴着上一个的尾巴执行（见 LoopOptions.minActionIntervalMs）
    await pace(controller?.signal ?? new AbortController().signal);

    const result = withActionableHint(await executor.execute(id, call.arguments), current);
    lastActionAt = now();
    await hooks.firePostToolUse({ id, tool: call.name, args, turn, result });

    const ok = !("error" in result);
    if (!ok) state.errors += 1;
    telemetry.toolCall({ id, tool: call.name, status: ok ? "ok" : "error", durationMs: now() - startedAt });
    emit({ type: "tool_result", id, tool: call.name, result });
    return result;
  }

  async function run(input: string): Promise<string> {
    if (running) {
      throw new Error("pageelf: 同一个循环实例不能并发 run()。请用 createLocalSession 串行化，或每个会话一个循环实例。");
    }
    running = true;
    // 每次 run 都是新的开始：上一次的 abort 不该影响这一次（和 session.send 的语义对齐）
    aborted = false;
    controller = new AbortController();
    lastActionAt = null; // 新的一次 run：第一个动作不等
    const signal = controller.signal;

    try {
      // 存一份用于预算估算（真正发出去的 system 每轮重建，见下面的 history.build(turnSystem)）
      history.setSystem([{ role: "system", content: systemPrompt }]);
      history.append({ role: "user", content: input });
      emit({ type: "user", text: input });

      const state: CallState = {
        errors: 0,
        budgetNotified: false,
        batch: new Set<string>(),
        lastSignature: null,
        streak: 0,
      };
      let nudges = 0;

      for (let turn = 0; turn < maxTurns; turn++) {
        if (stopped()) {
          emit({ type: "cancelled" });
          return "（已取消）";
        }

        if (history.needsCompaction()) {
          await history.compact(llm, { signal });
          emit({ type: "notice", text: "上下文接近预算，已压缩历史" });
        }

        // 先等页面落定，再取快照：上一步动作刚带出来的元素，这一步才看得到（见 defaultSettle）。
        // 纯聊天没有页面，也就没有「落定」要等 —— 省掉每轮一次宏任务 + 一帧。
        if (registry) await settle();
        const snapshot = registry?.snapshot() ?? EMPTY_SNAPSHOT;
        const protocol = buildProtocol(snapshot.actions);
        for (const [name, id] of protocol.nameToId) knownNames.set(name, id);

        // system 每轮重建：页面可能已经被上一步操作改变了
        const turnSystem: LlmMessage = {
          role: "system",
          content: registry ? systemPrompt + renderPageContext(snapshot, context) : systemPrompt,
        };

        let result: LlmResult;
        try {
          // `signal` 让「停止」真的能停住；`onDelta` 让模型边生成边吐字
          result = await llm(history.build([turnSystem]), protocol.tools, {
            signal,
            onDelta: (text) => emit({ type: "assistant_delta", text }),
          });
        } catch (error) {
          // 取消不是失败：不发 error（面板会渲染成红色故障），发 cancelled
          if (isAborted(error) || signal.aborted) {
            emit({ type: "cancelled" });
            return "（已取消）";
          }
          const message = error instanceof Error ? error.message : String(error);
          emit({ type: "error", code: "LLM_FAILED", message });
          return `（模型调用失败：${message}）`;
        }

        const content = (result.content ?? "").trim();
        const toolCalls = result.toolCalls ?? [];
        // 有动作的轮次里，这句话是「动手前的说明」，单独发一条 assistant；
        // 没有动作的轮次，它就是最终回答，只发 final —— 同一句话不发两遍
        // （聊天面板上重复的那行特别扎眼，因为它没有任何附加信息）。
        if (content && toolCalls.length > 0) emit({ type: "assistant", text: content });

        if (toolCalls.length === 0) {
          if (content) {
            // 自己的回答也要进历史：否则下一轮（聊天里的追问）看不到自己刚说过什么
            history.append({ role: "assistant", content });
            emit({ type: "final", text: content });
            return content;
          }
          if (nudges >= maxNudges) {
            emit({ type: "notice", text: "模型连续空回复，已停止" });
            return "（模型没有给出回答）";
          }
          nudges += 1;
          history.append({ role: "user", content: NUDGE });
          emit({ type: "notice", text: NUDGE });
          continue;
        }

        // 一次响应里的多个调用必须**逐条**回填 role="tool"，少一条配对就断，服务端会 400
        history.append({ role: "assistant", content: result.content ?? "", toolCalls });

        state.batch.clear();
        for (const call of toolCalls) {
          if (stopped()) {
            emit({ type: "cancelled" });
            return "（已取消）";
          }

          let outcome: ExecResult;
          try {
            outcome = await performCall(call, turn, snapshot, protocol, state);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            state.errors += 1;
            outcome = { error: { code: "EXECUTION_FAILED", message: `动作 ${call.name} 执行异常: ${message}` } };
          }

          history.append({
            role: "tool",
            content: truncateToolResult(JSON.stringify(outcome), history.maxToolResultTokens),
            toolCallId: call.id,
            name: call.name,
          });
        }

        if (state.errors >= errorBudget && !state.budgetNotified) {
          state.budgetNotified = true;
          history.append({ role: "user", content: `已经失败 ${state.errors} 次，不要再重试同样的动作。${NUDGE}` });
          emit({ type: "notice", text: `错误预算耗尽（失败 ${state.errors} 次）` });
        }
      }

      emit({ type: "notice", text: MAX_TURNS_NOTICE });
      return MAX_TURNS_NOTICE;
    } finally {
      running = false;
      controller = null;
    }
  }

  return {
    run,
    reset() {
      history.clear();
      knownNames.clear();
    },
    abort() {
      aborted = true;
      controller?.abort();
    },
    history,
    hooks,
    telemetry,
  };
}

/**
 * 错误要「可行动」：模型看不到 DOM，只能靠错误信息自救。
 * 只说「未知动作」等于让它瞎猜；告诉它「现在有哪些动作」它才有下一步。
 */
function withActionableHint(result: ExecResult, snapshot: Snapshot): ExecResult {
  if (!("error" in result)) return result;
  const { code, message } = result.error;

  if (code === "ACTION_NOT_FOUND") {
    return { error: { code, message: `${message}。当前可用动作：${listActionIds(snapshot)}` } };
  }
  if (code === "ACTION_UNAVAILABLE") {
    // 已经带了确切原因（元素被禁用 / 声明的前置条件不满足，见 core 的 executor）时不要再猜：
    // 猜「被裁剪了」会把模型支使去做无用功（滚动、搜索），而真正该做的是「先选中一行」。
    if (message.includes("原因：")) {
      return { error: { code, message: `${message}。当前可用动作：${listActionIds(snapshot)}` } };
    }
    return {
      error: {
        code,
        message: `${message}。它可能被可见性 / 作用域裁剪了：先调用探索动作（pageelf_reveal_* / pageelf_scroll_*）把它带进可见区，或先用搜索、筛选缩小范围。当前可用动作：${listActionIds(snapshot)}`,
      },
    };
  }
  return result;
}

function safeParse(json: string): Record<string, unknown> {
  try {
    return json ? (JSON.parse(json) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
