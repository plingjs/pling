import { reactive } from "vue";
import type { ToolCall, ToolMeta } from "./types";

export interface RegisteredTool {
  meta: ToolMeta;
  fn: (...args: unknown[]) => unknown;
  calls: number;
}

export interface Toolkit {
  /**
   * 把一个普通函数登记为工具，返回一个**功能完全相同**的函数。
   * 用法上零负担：`const addTodo = toolkit.tool(meta, fn)`，代码里照常 `@click="addTodo(x)"`。
   * 差别只在于——它同时可被面板 / 未来的 agent 调用，并经过统一拦截。
   */
  tool<A extends unknown[]>(meta: ToolMeta, fn: (...args: A) => unknown): (...args: A) => unknown;
  /** 工具面板 / agent 的调用入口 */
  invoke(id: string, args?: unknown[]): unknown;
  /** 插入 / 拦截：每次工具调用（无论来自哪条路径）都会触发 */
  intercept(listener: (call: ToolCall) => void): () => void;
  readonly tools: RegisteredTool[];
  readonly log: ToolCall[];
}

export function createToolkit(): Toolkit {
  const tools = reactive<RegisteredTool[]>([]);
  const log = reactive<ToolCall[]>([]);
  const listeners = new Set<(call: ToolCall) => void>();

  function dispatch(id: string, args: unknown[], source: ToolCall["source"]): unknown {
    const tool = tools.find((item) => item.meta.id === id);
    if (!tool) throw new Error(`未注册的工具: ${id}`);

    tool.calls += 1;
    const call: ToolCall = { id, args, source };
    log.push(call);
    for (const listener of listeners) listener(call);
    return tool.fn(...args);
  }

  return {
    tool(meta, fn) {
      if (tools.some((item) => item.meta.id === meta.id)) {
        throw new Error(`工具 id 重复: ${meta.id}`);
      }
      tools.push({ meta, fn: fn as (...args: unknown[]) => unknown, calls: 0 });
      // 返回同一个函数（只是被"包"了一层），使用方感知不到差别
      return (...args) => dispatch(meta.id, args, "ui");
    },

    invoke(id, args = []) {
      return dispatch(id, args, "panel");
    },

    intercept(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    tools,
    log,
  };
}
