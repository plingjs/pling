import { createPolicy, createRegistry, type Availability, type Kind, type Policy, type Primitive, type Registry } from "@pageelf/core";
import type { SessionEvent } from "../src/types";

export interface FakeAction {
  id: string;
  primitive?: Primitive;
  kind?: Kind;
  description?: string;
  scope?: string;
  fidelity?: "high" | "auto" | "low";
  available?: Availability | (() => Availability);
  visible?: boolean;
  onRun?: (args: Record<string, unknown>) => unknown;
}

export function makeRegistry(actions: readonly FakeAction[]): Registry {
  const registry = createRegistry();
  for (const action of actions) {
    registry.bind({
      descriptor: {
        id: action.id,
        primitive: action.primitive ?? "click",
        description: action.description ?? action.id,
        ...(action.kind ? { kind: action.kind } : {}),
        ...(action.scope ? { scope: action.scope } : {}),
        ...(action.fidelity ? { fidelity: action.fidelity } : {}),
      },
      isAvailable: () => (typeof action.available === "function" ? action.available() : action.available ?? true),
      ...(action.visible === false ? { isVisible: () => false } : {}),
      run: async (args) => {
        action.onRun?.(args);
      },
    });
  }
  return registry;
}

/** 全部批准（danger 也只批本次）—— 测试里少写样板 */
export const allowAll: Policy = createPolicy(async () => "always");

/** 无确认通道：read 放行，write / danger 一律拒绝（fail-closed） */
export const denyWrites: Policy = createPolicy(null);

/** 拒绝一切需要确认的动作 */
export const rejectAll: Policy = createPolicy(async () => false);

/**
 * 测试里默认关掉「页面落定」的等待：它只为真实浏览器的渲染/观察者时序服务，
 * 在 jsdom 里只会白等一轮宏任务 + 一帧、拖慢套件。落定本身的契约有专门用例（loop.test.ts）。
 */
export const noSettle = async (): Promise<void> => {};

export function ofType<T extends SessionEvent["type"]>(
  events: readonly SessionEvent[],
  type: T,
): Array<Extract<SessionEvent, { type: T }>> {
  return events.filter((event): event is Extract<SessionEvent, { type: T }> => event.type === type);
}

export function collectEvents(): { events: SessionEvent[]; onEvent: (event: SessionEvent) => void } {
  const events: SessionEvent[] = [];
  return { events, onEvent: (event) => events.push(event) };
}
