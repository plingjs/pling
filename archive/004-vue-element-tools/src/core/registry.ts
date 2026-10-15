import { ActionError } from "./errors";
import type { LlmToolSchema } from "./llm";
import { mergeParams } from "./primitives";
import type { Binding, JsonSchema, Kind, Primitive, StateExposure } from "./types";
import { resolveKind } from "./types";

/** 对模型可见的 action 视图（快照元素） */
export interface ActionView {
  id: string;
  primitive: Primitive;
  description: string;
  kind: Kind;
  params: JsonSchema;
}

/** 页面快照：交给模型的「世界观」——当前可用的动作 + 暴露的状态 */
export interface Snapshot {
  actions: ActionView[];
  state: Record<string, unknown>;
}

export interface Registry {
  /** 绑定元素（随组件生命周期注册 / 注销），返回解绑函数 */
  bind(binding: Binding): () => void;
  /** 暴露状态，返回取消暴露函数 */
  expose(exposure: StateExposure): () => void;
  get(id: string): Binding | undefined;
  /** 只包含「此刻可用」的 action —— 对应 §6 流水线第 5 步的过滤 */
  snapshot(): Snapshot;
  toolSchemas(): LlmToolSchema[];
  onChange(listener: () => void): () => void;
}

export function createRegistry(): Registry {
  const bindings = new Map<string, Binding>();
  const exposures = new Map<string, StateExposure>();
  const listeners = new Set<() => void>();

  const emit = (): void => {
    for (const listener of listeners) listener();
  };

  return {
    bind(binding) {
      const { id } = binding.descriptor;
      if (bindings.has(id)) {
        throw new ActionError("DUPLICATE_ACTION_ID", `action id 重复: ${id}（id 必须全局唯一）`);
      }
      bindings.set(id, binding);
      emit();
      return () => {
        bindings.delete(id);
        emit();
      };
    },

    expose(exposure) {
      if (exposures.has(exposure.key)) {
        throw new ActionError("DUPLICATE_STATE_KEY", `state key 重复: ${exposure.key}`);
      }
      exposures.set(exposure.key, exposure);
      emit();
      return () => {
        exposures.delete(exposure.key);
        emit();
      };
    },

    get(id) {
      return bindings.get(id);
    },

    snapshot() {
      const actions: ActionView[] = [];
      for (const binding of bindings.values()) {
        if (!binding.isAvailable()) continue;
        const { id, primitive, description, kind, params } = binding.descriptor;
        actions.push({
          id,
          primitive,
          description,
          kind: resolveKind(primitive, kind),
          params: mergeParams(primitive, params),
        });
      }
      const state: Record<string, unknown> = {};
      for (const exposure of exposures.values()) {
        state[exposure.key] = exposure.read();
      }
      return { actions, state };
    },

    toolSchemas() {
      return this.snapshot().actions.map((action) => ({
        type: "function" as const,
        function: {
          name: action.id,
          description: `${action.description}（原语: ${action.primitive}）`,
          parameters: action.params,
        },
      }));
    },

    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
