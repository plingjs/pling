import { ActionError } from "./errors";
import { actionShapeOf } from "./ids";
import type { LlmToolSchema } from "./llm";
import { mergeParams } from "./primitives";
import { sanitizeState, type StateLimits } from "./state";
import type {
  Approval,
  Binding,
  DefaultApproval,
  Fidelity,
  JsonSchema,
  Kind,
  Primitive,
  RecordDeclaration,
  StateExposure,
} from "./types";
import { readAvailability, resolveApproval, resolveKind } from "./types";

/** 对模型可见的 action 视图（快照元素） */
export interface ActionView {
  id: string;
  primitive: Primitive;
  description: string;
  kind: Kind;
  /** 确认策略（由 `kind` + 声明里的 `confirm` 解析而来；policy 只认它） */
  approval: Approval;
  params: JsonSchema;
  /** 作用域（省略 = 全局动作） */
  scope?: string;
  /** 触发保真度 */
  fidelity: Fidelity;
}

/**
 * 作用域元信息 —— 006 新增。
 * 裁剪只省 token，不长脑子；模型必须知道「这里还有没展示出来的东西」以及「怎么找」。
 */
export interface ScopeInfo {
  id: string;
  /** 面向模型的区域名（如「订单列表」） */
  label?: string;
  /** 已声明且可用的动作总数（含当前没暴露的） */
  total: number;
  /** 当前暴露的动作数 */
  visible: number;
  /** 是否还有未暴露的动作 */
  hasMore: boolean;
  /** 此刻可用的探索动作 id（滚动容器 / 滚动页面到该区域） */
  explore: string[];
}

/** 作用域声明（一般由 `v-scope` 产生） */
export interface ScopeDeclaration {
  id: string;
  label?: string;
  /** 该作用域自动生成的探索动作 id */
  explore?: string[];
}

export interface StateView {
  key: string;
  /** 面向模型的说明（面板会给开发者看） */
  description?: string;
  /** 有界序列化之后的值 */
  value: unknown;
}

/**
 * 「存在，但此刻不可用」的动作。
 *
 * 它**不进** `actions`（免得模型去点一个点不动的按钮），但也不能不告诉模型：
 * 只从清单里消失，模型就会认为「这个页面没有这个功能」。
 * 带上原因，它就能先补齐前置条件（先选中 / 先清空筛选 / 先关掉弹窗）。
 */
export interface UnavailableView {
  id: string;
  description: string;
  /** 为什么不能用（框架给的：disabled / 不可见 / 被遮罩；或开发者声明的业务前置条件） */
  reason?: string;
}

/** 快照里最多带几**类**不可用动作（同一形状只占一个名额，见 snapshot()） */
export const MAX_UNAVAILABLE_IN_SNAPSHOT = 20;

/**
 * 一条记录投影给模型的样子（字段已经过有界序列化）。
 *
 * `source` 是给**人**看的（面板 / 审计）：`declared` = 开发者声明的，
 * `derived` = 框架自己推出来的（S2b：从行内动作的 id 形状里认出「这里有一批行」）。
 * 模型不需要知道这个区别，但「没人保证过的东西」必须能被看出来。
 */
export interface RecordView {
  id: string;
  label?: string;
  fields: Record<string, unknown>;
  scope?: string;
  source: "declared" | "derived";
}

/** 记录的裁剪上限：42 行列表不能把上下文顶爆 */
export interface RecordLimits {
  /** 快照里最多列几条记录，默认 30（其余只报数） */
  maxRecords?: number;
  /** 单条记录的字段序列化上限（比状态更紧：字段数 × 行数） */
  fields?: StateLimits;
}

export const DEFAULT_RECORD_LIMITS: Required<RecordLimits> = {
  maxRecords: 30,
  // 深度 1 就够：一行就是一层键值；字符串压到 120，别让一条备注吃掉整段预算
  fields: { maxDepth: 2, maxKeys: 12, maxString: 120 },
};

/** 页面快照：交给模型的「世界观」——当前可用的动作 + 暴露的状态 + 区域裁剪情况 */
export interface Snapshot {
  actions: ActionView[];
  /**
   * 这一页的「行」：一行业务数据一条（`v-record` 声明 / S2b 由动作形状派生）。
   * 按作用域裁剪 + 条数上限，完整数量看 `recordsTotal`。
   */
  records: RecordView[];
  /** 已声明的记录总数（含被裁剪掉没进上面列表的） */
  recordsTotal: number;
  /** 状态（key → 有界序列化后的值）：直接拼进模型上下文 */
  state: Record<string, unknown>;
  /** 同上，但带上说明——给面板 / 审计看，人需要知道「这组状态是什么」 */
  stateViews: StateView[];
  /** 已声明且可用的动作总数（未做任何裁剪），用于观察裁剪效果 */
  total: number;
  /**
   * 已声明但此刻不可用的动作（是否带原因由声明方决定）。**同一形状只留一条**
   * （`remove@order:*` 是同一类动作，42 行不该产生 42 条一模一样的原因）；
   * 有长度上限 `MAX_UNAVAILABLE_IN_SNAPSHOT`，完整数量看 `unavailableTotal`。
   */
  unavailable: UnavailableView[];
  /** 不可用动作的总数（含没进上面那个列表的） */
  unavailableTotal: number;
  /** 区域裁剪元信息 */
  scopes: ScopeInfo[];
}

export interface Registry {
  /** 绑定元素（随组件生命周期注册 / 注销），返回解绑函数 */
  bind(binding: Binding): () => void;
  /** 声明一行业务数据（随组件生命周期注册 / 注销），返回取消声明函数 */
  declareRecord(record: RecordDeclaration): () => void;
  /** 暴露状态，返回取消暴露函数 */
  expose(exposure: StateExposure): () => void;
  /** 声明一个作用域（标签 / 探索动作），返回取消声明函数 */
  declareScope(declaration: ScopeDeclaration): () => void;
  get(id: string): Binding | undefined;
  /** 手动设置「活跃的作用域」（保留 005 的用法） */
  setActiveScopes(scopes: Iterable<string>): void;
  /** 由可见性自动驱动的作用域（`v-scope` + IntersectionObserver） */
  setAutoScopes(scopes: Iterable<string>): void;
  /** 某个作用域此刻是否活跃（手动 ∪ 自动） */
  isScopeActive(scope: string): boolean;
  /**
   * 没写 `confirm` 的动作默认怎么处理（`"kind"` | `"danger"`）。
   * 应用在配置里选了之后由适配器调 `setDefaultApproval` 落下来 —— 声明期的事，改了就影响后续快照。
   */
  readonly defaultApproval: DefaultApproval;
  setDefaultApproval(mode: DefaultApproval): void;
  /** 只包含「此刻可用 + 在活跃作用域内 + 落在可见区」的 action —— 执行流水线第 5 步的过滤 */
  snapshot(): Snapshot;
  toolSchemas(): LlmToolSchema[];
  onChange(listener: () => void): () => void;
}

export interface RegistryOptions {
  /** 状态暴露的有界序列化上限（见 `sanitizeState`） */
  stateLimits?: StateLimits;
  /** 记录（行数据）的裁剪上限 */
  recordLimits?: RecordLimits;
  /** 没写 `confirm` 的动作默认怎么办，默认 `"danger"`（只有 danger 问） */
  defaultApproval?: DefaultApproval;
}

export function createRegistry(options: RegistryOptions = {}): Registry {
  let defaultApproval: DefaultApproval = options.defaultApproval ?? "danger";
  const recordLimits: Required<RecordLimits> = { ...DEFAULT_RECORD_LIMITS, ...options.recordLimits };
  const bindings = new Map<string, Binding>();
  const records = new Map<string, RecordDeclaration>();
  const exposures = new Map<string, StateExposure>();
  const declarations = new Map<string, ScopeDeclaration>();
  const listeners = new Set<() => void>();
  let manualScopes = new Set<string>();
  let autoScopes = new Set<string>();

  const emit = (): void => {
    for (const listener of listeners) listener();
  };

  const isScopeActive = (scope: string): boolean => manualScopes.has(scope) || autoScopes.has(scope);

  const scopeOf = (binding: Binding): string | undefined =>
    binding.resolveScope ? binding.resolveScope() : binding.descriptor.scope;

  return {
    get defaultApproval() {
      return defaultApproval;
    },
    setDefaultApproval(mode) {
      if (mode === defaultApproval) return;
      defaultApproval = mode;
      // 声明期的设定变了 → 快照（含给模型的 approval 标记）跟着变，面板 / 审计也刷新
      emit();
    },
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

    declareRecord(record) {
      // 同一个 id 重复声明：**先到先得**，不抛异常。
      // 它是只读数据，不该因为业务给不出唯一主键（v-for 的 :key 不唯一这类小毛病）
      // 就把整页渲染搞崩 —— 适配器会在开发期告警，模型那边只是少看到一个字段。
      if (records.has(record.id)) return () => {};
      records.set(record.id, record);
      emit();
      return () => {
        if (records.get(record.id) !== record) return; // 已经被别人顶掉 / 已经注销过
        records.delete(record.id);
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

    declareScope(declaration) {
      declarations.set(declaration.id, declaration);
      emit();
      return () => {
        declarations.delete(declaration.id);
        emit();
      };
    },

    get(id) {
      return bindings.get(id);
    },

    setActiveScopes(scopes) {
      manualScopes = new Set(scopes);
      emit();
    },

    setAutoScopes(scopes) {
      autoScopes = new Set(scopes);
      emit();
    },

    isScopeActive,

    snapshot() {
      const actions: ActionView[] = [];
      const recordViews: RecordView[] = [];
      const stats = new Map<string, { total: number; visible: number }>();
      const unavailable: UnavailableView[] = [];
      const unavailableShapes = new Set<string>();
      let total = 0;
      let unavailableTotal = 0;

      for (const record of records.values()) {
        const scope = record.resolveScope ? record.resolveScope() : record.scope;
        // 与动作同一条裁剪链：区域不活跃 → 这行数据也不进快照（但仍计入总数）
        if (scope !== undefined && !isScopeActive(scope)) continue;
        if (recordViews.length >= recordLimits.maxRecords) continue;
        let fields: Record<string, unknown>;
        try {
          const raw = typeof record.fields === "function" ? record.fields() : (record.fields ?? {});
          fields = (sanitizeState(raw, recordLimits.fields) ?? {}) as Record<string, unknown>;
        } catch (error) {
          // 读失败也不能拖垮整个快照（和状态一个道理）
          fields = { "（读取失败）": error instanceof Error ? error.message : String(error) };
        }
        recordViews.push({
          id: record.id,
          ...(record.label === undefined ? {} : { label: record.label }),
          fields,
          scope,
          source: "declared",
        });
      }

      for (const binding of bindings.values()) {
        const availability = readAvailability(binding.isAvailable());
        if (!availability.available) {
          unavailableTotal += 1;
          // 同形状只留一条：42 行列表被遮罩盖住时是 126 个「一样的原因」，
          // 全带上是纯浪费 —— 真正有用的信息是「这一**类**动作用不了，因为 X」。
          const shape = actionShapeOf(binding.descriptor.id);
          if (unavailable.length < MAX_UNAVAILABLE_IN_SNAPSHOT && !unavailableShapes.has(shape)) {
            unavailableShapes.add(shape);
            unavailable.push({
              id: binding.descriptor.id,
              description: binding.descriptor.description,
              ...(availability.reason === undefined ? {} : { reason: availability.reason }),
            });
          }
          continue;
        }
        total += 1;

        const scope = scopeOf(binding);
        if (scope !== undefined) {
          const stat = stats.get(scope) ?? { total: 0, visible: 0 };
          stat.total += 1;
          stats.set(scope, stat);
        }

        // 作用域裁剪：全局动作始终暴露；带作用域的动作只在活跃作用域内暴露
        if (scope !== undefined && !isScopeActive(scope)) continue;
        // 可见性裁剪：元素没进入可视区就不暴露（但计入 total，供 hasMore 判断）
        if (binding.isVisible && !binding.isVisible()) continue;

        if (scope !== undefined) stats.get(scope)!.visible += 1;

        const { id, primitive, description, kind, params, fidelity, confirm } = binding.descriptor;
        const resolvedKind = resolveKind(primitive, kind);
        actions.push({
          id,
          primitive,
          description,
          kind: resolvedKind,
          approval: resolveApproval(resolvedKind, confirm, defaultApproval),
          params: mergeParams(primitive, params),
          scope,
          fidelity: fidelity ?? "high",
        });
      }

      const state: Record<string, unknown> = {};
      const stateViews: StateView[] = [];
      for (const exposure of exposures.values()) {
        // 状态是页面数据：先有界序列化，再交给模型；读失败也不能拖垮整个快照
        let value: unknown;
        try {
          value = sanitizeState(exposure.read(), options.stateLimits);
        } catch (error) {
          value = `（读取失败：${error instanceof Error ? error.message : String(error)}）`;
        }
        state[exposure.key] = value;
        stateViews.push({
          key: exposure.key,
          ...(exposure.description === undefined ? {} : { description: exposure.description }),
          value,
        });
      }

      const scopeIds = new Set<string>([...declarations.keys(), ...stats.keys()]);
      const scopes: ScopeInfo[] = [];
      for (const id of scopeIds) {
        const stat = stats.get(id) ?? { total: 0, visible: 0 };
        const declaration = declarations.get(id);
        const explore = (declaration?.explore ?? []).filter((actionId) => {
          const binding = bindings.get(actionId);
          if (!binding || !readAvailability(binding.isAvailable()).available) return false;
          return !binding.isVisible || binding.isVisible();
        });
        scopes.push({
          id,
          label: declaration?.label,
          total: stat.total,
          visible: stat.visible,
          hasMore: stat.total > stat.visible,
          explore,
        });
      }

      return {
        actions,
        records: recordViews,
        recordsTotal: records.size,
        state,
        stateViews,
        total,
        unavailable,
        unavailableTotal,
        scopes,
      };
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
