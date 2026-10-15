import { createAgentLoop, type AgentLoop, type LoopOptions } from "./loop";
import type { SessionEvent } from "./types";

/**
 * 会话：把「循环」包成「可串行驱动、可取消、有事件流」的东西。
 *
 * 这一层是**同构缝**：面板和业务只依赖 `AgentSession`，不关心循环跑在哪。
 *   - `createLocalSession`（本文件）：循环在浏览器，模型调用走注入的 `Llm`
 *   - `createRemoteSession`（M4，薄 Node 层）：循环在服务端，浏览器只做
 *     「上报快照 + 执行动作 + 回传结果」。它对外的 `send / cancel / events` 完全一样，
 *     所以将来切换拓扑 = 换一个构造调用，业务代码零改动。
 */
export type SessionStatus = "idle" | "running" | "cancelled";

export interface AgentSession {
  readonly id: string;
  /** 串行发送：同一时刻只跑一次循环，前一次没结束的会排队 */
  send(input: string): Promise<string>;
  /** 请求取消：正在飞的模型调用会被中止，循环在下一个安全点退出 */
  cancel(): void;
  reset(): void;
  status(): SessionStatus;
  /** 已发生的事件（面板据此渲染） */
  events(): readonly SessionEvent[];
  /** 循环本体（评测 / 调试需要挂钩子时用） */
  readonly loop: AgentLoop;
}

let seq = 0;

export function createLocalSession(options: LoopOptions & { id?: string }): AgentSession {
  const events: SessionEvent[] = [];
  let cancelled = false;
  let status: SessionStatus = "idle";

  const loop = createAgentLoop({
    ...options,
    shouldStop: () => cancelled || (options.shouldStop?.() ?? false),
    onEvent: (event) => {
      events.push(event);
      options.onEvent?.(event);
    },
  });

  let tail: Promise<unknown> = Promise.resolve();

  return {
    id: options.id ?? `session_${++seq}`,
    loop,
    send(input: string): Promise<string> {
      // 同步重置取消标记：必须在「入队那一刻」而不是「真正开始跑那一刻」，
      // 否则 send() 之后立刻 cancel() 会被任务启动时的重置吃掉。
      // 语义：cancel 取消的是「当前正在跑的 + 已经排队的」。
      cancelled = false;
      const task = tail.then(async () => {
        status = "running";
        try {
          return await loop.run(input);
        } finally {
          status = cancelled ? "cancelled" : "idle";
        }
      });
      tail = task.catch(() => undefined);
      return task;
    },
    cancel(): void {
      cancelled = true;
      // 只记标记等于「等它自己跑完」：在飞的请求要真的打断，
      // 否则聊天里点「停止」毫无反应（002 那次实测就吃过这个亏）。
      loop.abort();
      status = "cancelled";
    },
    reset(): void {
      loop.reset();
      events.length = 0;
      cancelled = false;
      status = "idle";
    },
    status: () => status,
    events: () => events,
  };
}
