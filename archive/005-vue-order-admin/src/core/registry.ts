import { ActionError } from "./errors";
import type { LlmToolSchema } from "./llm";
import { mergeParams } from "./primitives";
import type { Binding, Fidelity, JsonSchema, Kind, Primitive, StateExposure } from "./types";
import { resolveKind } from "./types";

/** 对模型可见的 action 视图（快照元素） */
export interface ActionView {
  id: string;
  primitive: Primitive;
  description: string;
  kind: Kind;
  params: JsonSchema;
  /** 作用域（省略 = 全局） */
  scope?: string;
  /** 触发保真度 */
  fidelity: Fidelity;
}

/** 页面快照：交给模型的「世界观」——当前可用的动作 + 暴露的状态 */
export interface Snapshot {
  actions: ActionView[];
  state: Record<string, unknown>;
  /** 已声明且可用的动作总数（未做作用域裁剪），用于观察裁剪效果 */
  total: number;
}

export interface Registry {
  /** 绑定元素（随组件生命周期注册 / 注销），返回解绑函数 */
  bind(binding: Binding): () => void;
  /** 暴露状态，返回取消暴露函数 */
  expose(exposure: StateExposure): () => void;
  get(id: string): Binding | undefined;
  /** 设置「当前活跃的作用域」；不在活跃作用域内、且非全局的动作会被裁剪掉 */
  setActiveScopes(scopes: Iterable<string>): void;
  /** 只包含「此刻可用 + 在活跃作用域内」的 action —— 对应 §6 流水线第 5 步的过滤 */
  snapshot(): Snapshot;
  toolSchemas(): LlmToolSchema[];
  onChange(listener: () => void): () => void;
}

export function createRegistry(): Registry {
  const bindings = new Map<string, Binding>();
  const exposures = new Map<string, StateExposure>();
  const listeners = new Set<() => void>();
  let activeScopes = new Set<string>();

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
      let total = 0;
      for (const binding of bindings.values()) {
        if (!binding.isAvailable()) continue;
        total += 1;
        const { id, primitive, description, kind, params, scope, fidelity } = binding.descriptor;
        // 作用域裁剪：全局动作始终暴露；带作用域的动作只在活跃作用域内暴露
        if (scope !== undefined && !activeScopes.has(scope)) continue;
        actions.push({
          id,
          primitive,
          description,
          kind: resolveKind(primitive, kind),
          params: mergeParams(primitive, params),
          scope,
          fidelity: fidelity ?? "high",
        });
      }
      const state: Record<string, unknown> = {};
      for (const exposure of exposures.values()) {
        state[exposure.key] = exposure.read();
      }
      return { actions, state, total };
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

    setActiveScopes(scopes) {
      activeScopes = new Set(scopes);
      emit();
    },
  };
}
