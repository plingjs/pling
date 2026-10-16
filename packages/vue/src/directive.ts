import { inject, type App, type Directive, type InjectionKey } from "vue";
import { checkActionable, describeElement, performPrimitive } from "./dom";
import {
  createRegistry,
  resolveKind,
  type ActionDescriptor,
  type Fidelity,
  type Kind,
  type Primitive,
  type RecordDeclaration,
  type Registry,
} from "@pageelf/core";
import { resolveAgentConfig, type AgentConfigOverrides, type AgentRuntimeOptions } from "@pageelf/agent";
import { readViteEnv } from "./env";
import { normalizeRecordValue, recordSignature, rewireFields, toDeclaration, type RecordValue } from "./record";
import { createScopeController, nearestScope, type ScopeController, type ScopeControllerOptions } from "./scope";
import { resolveTarget, targetWarning } from "./target";

export interface ToolOptions {
  /** 给 agent 的说明（必填）：这个元素是什么、做什么 */
  desc: string;
  /** 稳定 id；列表项建议显式传入，否则自动生成 */
  id?: string;
  /** 风险等级，默认 write（fail-closed） */
  kind?: Kind;
  /**
   * 确认策略（省略 = 按 `kind` 推导）：
   *   `false`     担保这个动作不用问（danger 也能标，但会告警）
   *   `true`      要问（读操作也能标，比如「导出全量数据」）
   *   `"always"`  每次都问，且不给「总是允许」
   */
  confirm?: boolean | "always";
  /** 覆盖动作类型推断（默认：表单输入→type，其余→click） */
  action?: "click" | "fill" | "select" | "press";
  /** action: "press" 时按哪个键，默认 Enter */
  key?: string;
  /**
   * 作用域：省略时自动继承最近的 `v-scope` 容器。
   * 显式传入且没有对应容器时，只能被 `setActiveScopes()` 手动激活（005 的用法）。
   */
  scope?: string;
  /** 覆盖保真度推断（显式声明后不再自动定位目标） */
  fidelity?: Fidelity;
  /** 显式指定动作目标：在声明元素内部查找的 CSS 选择器（候选不唯一时用它消歧） */
  target?: string;
  /** 关掉「自动定位内层原生元素」，默认开启 */
  autoTarget?: boolean;
  /**
   * 可选：业务前置条件 —— 元素在，但此刻不该 / 不能操作时用它。
   * 返回 `false` 表示不可用；返回**字符串**时，这个字符串就是原因，
   * 会随快照和执行错误一起给到模型，例如：
   *   `available: () => (selected.value ? true : "先选中至少一条订单")`
   */
  available?: () => boolean | string | undefined;
  /** 可选：注入行为，保证触发（自定义组件 / DOM 模拟不可靠时用） */
  run?: (value?: unknown) => void;
}

/** `v-scope` 的取值：字符串 = id；对象可带区域名 */
export type ScopeValue = string | { id: string; label?: string };

/**
 * 问答入口（`<AgentDock />`）的接线 —— 都属于**应用级**，写一次。
 *
 * 全部可选：什么都不给就是「从 `.env.local` 读配置、闸门关着、循环跑在浏览器」。
 * 给 `llm` 就换成自己的实现（测试用脚本模型；上线换成走薄 Node 层的那份）。
 */
export type AgentSetup = Omit<AgentRuntimeOptions, "config" | "registry" | "gate"> & {
  /** 模型配置（只写想改的字段；没写的从 `.env.local` 的 `VITE_AGENT_*` 读） */
  config?: AgentConfigOverrides;
  /**
   * 确认通道开关：返回 false 时**所有**动作直接执行（危险动作也不问）。
   * 默认开启 —— 问不问由动作声明决定（`kind` + `confirm`），这个开关只决定
   * 「这个应用要不要提供人工确认通道」。
   */
  gate?: () => boolean;
};

export interface PageelfOptions {
  /**
   * 开发期告警出口，默认 `console.warn`。
   * 典型用法：接到自己的 logger / 调试面板；生产环境传 `() => {}` 静音。
   */
  onWarn?: (message: string) => void;
  /** 用自己的注册表（老写法是第一个参数直接传 registry） */
  registry?: Registry;
  /**
   * 可见性 / 层叠判定的注入点（`ScopeControllerOptions`）。
   * 绝大多数项目不用写；测试与特殊渲染环境（没有 `elementFromPoint`）用它注入命中测试。
   */
  scopes?: ScopeControllerOptions;
  /** 问答入口的接线（见 `AgentSetup`） */
  agent?: AgentSetup;
}

export interface PageelfElement {
  registry: Registry;
  plugin: { install(app: App): void };
  /** 可见性 / 作用域控制器（自动裁剪的引擎） */
  scopes: ScopeController;
  /** 声明「当前活跃的作用域」（手动通道，自动通道之外仍保留） */
  setActiveScopes(scopes: Iterable<string>): void;
  /** 应用级给的问答入口接线（`<AgentDock />` 会用它） */
  agent?: AgentSetup;
}

export const PAGEELF_KEY: InjectionKey<PageelfElement> = Symbol("pageelf");

/** 在组件里取到当前应用的 pageelf（含 registry） */
export function usePageelf(): PageelfElement {
  const found = inject(PAGEELF_KEY, null);
  if (!found) throw new Error("pageelf: 请先在应用上 app.use(pageelf.plugin)");
  return found;
}

interface Registered {
  signature: string;
  unbind: () => void;
}

const states = new WeakMap<Element, Registered>();
const scopeStates = new WeakMap<Element, Registered>();
let autoId = 0;

/** `v-record` 的登记状态：签名变了才重新登记（字段内容是实时读的） */
interface RegisteredRecord extends Registered {
  id: string;
  declaration: RecordDeclaration;
}

const recordStates = new WeakMap<Element, RegisteredRecord>();

function inferPrimitive(el: Element, options: ToolOptions): Primitive {
  if (options.action === "press") return "press";
  if (options.action === "click") return "click";
  if (options.action === "select") return "select";
  if (options.action === "fill") return "type";
  const tag = el.tagName.toLowerCase();
  if (tag === "select") return "select";
  if (tag === "textarea") return "type";
  if (tag === "input") {
    const type = (el as HTMLInputElement).type;
    return type === "checkbox" || type === "radio" ? "click" : "type";
  }
  return "click";
}

/**
 * `v-tool` 的取值：
 *   - 字符串 = 只给一句说明（最常见的写法：`v-tool="'删除这条待办'"`），id 自动生成
 *   - 对象 / 数组 = 需要控制 id、风险等级、作用域、注入行为时用
 */
export type ToolValue = string | ToolOptions | ToolOptions[];

/** 归一化成声明列表：字符串简写等价于 `{ desc }` */
export function toolOptionsOf(value: ToolValue): ToolOptions[] {
  if (typeof value === "string") return [{ desc: value }];
  return Array.isArray(value) ? value : [value];
}

/** 只取声明性字段做签名（忽略 run，避免内联函数导致每次渲染都重注册） */
function signatureOf(values: ToolOptions[]): string {
  return JSON.stringify(values.map((v) => [v.id, v.desc, v.kind, v.action, v.key, v.scope, v.fidelity]));
}

function normalizeScope(value: ScopeValue): { id: string; label?: string } {
  return typeof value === "string" ? { id: value } : { id: value.id, label: value.label };
}

function scopeSignature(value: ScopeValue): string {
  const { id, label } = normalizeScope(value);
  return JSON.stringify([id, label]);
}

/** 作用域 id → 合法 action 名片段（模型 function name 只接受字母数字与 _-） */
function slug(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_");
}

const NATIVE_RUN_VALUE: Partial<Record<Primitive, (args: Record<string, unknown>) => unknown>> = {
  type: (args) => args.text,
  select: (args) => args.value,
  press: (args) => args.key,
};

/**
 * 元素级工具：把 `v-tool` 声明登记成 action（一个元素可挂多个）。
 * 执行默认走 DOM 模拟；给了 `run` 则走注入。
 * 作用域默认继承最近的 `v-scope` 容器，可见性由 ScopeController 自动判定。
 */
/**
 * 建应用级实例。两种写法都行：
 *
 * ```ts
 * createPageelf({ agent: { config } })          // 推荐：一个对象说清所有事
 * createPageelf(myRegistry, { onWarn })         // 老写法：第一个参数传注册表
 * ```
 */
export function createPageelf(options?: PageelfOptions): PageelfElement;
export function createPageelf(registry: Registry | undefined, options?: PageelfOptions): PageelfElement;
export function createPageelf(
  // 注意别给 `first` 写默认值 `= {}`：JS 的默认参数在显式传 `undefined` 时也会生效，
  // 那样 `createPageelf(undefined, { onWarn })` 里的配置就被 `{}` 顶掉了。
  first: Registry | PageelfOptions | undefined,
  second: PageelfOptions = {},
): PageelfElement {
  const isRegistry = typeof (first as Registry | undefined)?.bind === "function" && typeof (first as Registry | undefined)?.snapshot === "function";
  // `createPageelf(undefined, { onWarn })` 这种老写法：第一个参数没给，配置在第二个
  const pageelfOptions: PageelfOptions = isRegistry ? second : ((first as PageelfOptions | undefined) ?? second);
  const registry: Registry = isRegistry
    ? (first as Registry)
    : (pageelfOptions.registry ?? createRegistry());

  const warn = pageelfOptions.onWarn ?? ((message: string) => console.warn(message));

  // 「动作没写 confirm 时默认问不问」是**声明期**设定，落在这里（注册表上）：
  // 三个来源与应用级配置同一条链 —— 默认值 ← `.env.local` ← `createPageelf({ agent: { config } })`。
  // `<AgentDock :config>` 更靠近页面，它拿到更具体的值后会再落一次。
  registry.setDefaultApproval(
    resolveAgentConfig({ env: readViteEnv(), config: pageelfOptions.agent?.config }).defaultApproval,
  );

  const scopes = createScopeController(pageelfOptions.scopes);
  scopes.onChange(() => registry.setAutoScopes(scopes.activeScopes()));

  function unregister(el: Element): void {
    const state = states.get(el);
    if (state) {
      state.unbind();
      states.delete(el);
    }
  }

  function unregisterRecord(el: Element): void {
    const state = recordStates.get(el);
    if (!state) return;
    state.unbind();
    recordStates.delete(el);
  }

  /**
   * 登记一行业务数据（`v-record`）。
   *
   * 它只往快照里加**读得到**的字段，不产生任何动作 —— 所以这里没有可用性、
   * 没有保真度、没有告警之外的兜底：读不出来的数据宁可没有，也不能编。
   */
  function registerRecord(el: Element, raw: RecordValue): void {
    const previous = recordStates.get(el);
    const { record, problem } = normalizeRecordValue(raw);
    if (!record) {
      if (problem) warn(problem);
      unregisterRecord(el);
      return;
    }
    // 同一行、只是数据变了：改字段引用就够了，不必注销再登记（42 行列表每渲染一次都重登记太吵）
    if (previous?.id === record.id && recordSignature(record) === previous.signature) {
      rewireFields(previous.declaration, record.fields);
      previous.declaration.label = record.label;
      return;
    }
    unregisterRecord(el);

    const declaration = toDeclaration(record, () => nearestScope(el));
    const unbind = registry.declareRecord(declaration);
    recordStates.set(el, { id: record.id, signature: recordSignature(record), declaration, unbind });
  }

  function register(el: Element, raw: ToolValue): void {
    unregister(el);
    const values = toolOptionsOf(raw);

    // 延迟解析：Vue 的指令 mounted 是「子先于父」，v-scope 的容器此刻可能还没 mounted
    const resolveScope = (): string | undefined => nearestScope(el);

    const unbinds = values.map((options) => {
      const id = options.id ?? `tool_${++autoId}`;
      const primitive = inferPrimitive(el, options);
      const resolution = resolveTarget(el, primitive, {
        hasInjectedRun: Boolean(options.run),
        declaredFidelity: options.fidelity,
        target: options.target,
        autoTarget: options.autoTarget,
      });
      const descriptor: ActionDescriptor = {
        id,
        primitive,
        description: options.desc,
        kind: options.kind,
        confirm: options.confirm,
        scope: options.scope,
        fidelity: resolution.fidelity,
      };

      // 注册期就能看出「多半不会生效」，就别等到模型点了才让人困惑
      const warning = targetWarning(id, el.tagName.toLowerCase(), primitive, resolution);
      if (warning) warn(warning);

      // 说明是模型唯一能看懂的东西：漏写就等于「注册了一个模型不敢用的动作」
      if (!options.desc?.trim()) warn(`v-tool「${id}」没有写说明（desc）：模型只能靠说明判断这个动作是干什么的`);

      // 危险动作被标成「不用问」是开发者的权利，但值得在开发期说一声：
      // 这条很容易是随手复制粘贴留下的，出了问题没人查得到。
      if (options.confirm === false && resolveKind(primitive, options.kind) === "danger") {
        warn(`v-tool「${id}」声明成了 confirm: false，但它是 danger 动作：执行前不会问用户`);
      }

      /** 原语作用在谁身上：目标默认在注册期算好，元素被重建时按同规则重算一次 */
      const currentTarget = (): Element => {
        if (resolution.element.isConnected || resolution.element === el) return resolution.element;
        const again = resolveTarget(el, primitive, {
          hasInjectedRun: Boolean(options.run),
          declaredFidelity: options.fidelity,
          target: options.target,
          autoTarget: options.autoTarget,
        });
        return again.element.isConnected ? again.element : el;
      };

      // 继承来的作用域 → 登记进可见性观察；显式作用域只有存在同 id 容器时才观察
      const inherited = resolveScope();
      const trackedScope = options.scope ?? inherited;
      const untrack =
        trackedScope && (options.scope === undefined || scopes.isDeclared(trackedScope))
          ? scopes.track(el, trackedScope)
          : null;

      const unbind = registry.bind({
        descriptor,
        // 可用性：元素本身（已挂载 / 未 disabled / 可见）→ 目标元素 → 开发者声明的前置条件。
        // 每一层都把**原因**带出去（见 packages/core 的 Availability）：模型据此知道下一步该做什么。
        isAvailable: () => {
          const own = checkActionable(el);
          if (!own.available) return own;
          if (resolution.element !== el) {
            const target = checkActionable(resolution.element);
            if (!target.available) return target;
          }
          // 层叠：几何上在视口里、但被遮罩 / 弹窗压住 —— 点下去会点到别人（浏览器实测的经典翻车）
          const cover = scopes.coverOf(currentTarget());
          if (cover) return { available: false, reason: `被 ${describeElement(cover)}盖住（可能是打开的弹窗或遮罩）` };
          const declared = options.available?.();
          if (typeof declared === "string") return { available: false, reason: declared };
          if (declared === false) return { available: false, reason: "当前不满足这个动作的前置条件" };
          return true;
        },
        isVisible: untrack ? () => scopes.isVisible(el) : undefined,
        resolveScope: options.scope === undefined ? resolveScope : undefined,
        run: async (args) => {
          if (options.run) {
            const pick = NATIVE_RUN_VALUE[primitive];
            options.run(primitive === "click" ? undefined : pick?.(args));
            return;
          }
          performPrimitive(
            currentTarget(),
            primitive,
            primitive === "press" ? { key: options.key ?? "Enter", ...args } : args,
          );
        },
      });

      return () => {
        untrack?.();
        unbind();
      };
    });

    states.set(el, {
      signature: signatureOf(values),
      unbind: () => unbindAll(unbinds),
    });
  }

  const toolDirective: Directive<HTMLElement, ToolValue> = {
    mounted(el, binding) {
      register(el, binding.value);
    },
    updated(el, binding) {
      if (states.get(el)?.signature !== signatureOf(toolOptionsOf(binding.value))) {
        register(el, binding.value);
      }
    },
    unmounted(el) {
      unregister(el);
    },
  };

  /**
   * 行级声明：把这一行的业务数据登记成模型读得到的记录。
   *
   * ```vue
   * <tr v-for="order in orders" :key="order.id" v-record="order">
   * ```
   */
  const recordDirective: Directive<HTMLElement, RecordValue> = {
    mounted(el, binding) {
      registerRecord(el, binding.value);
    },
    updated(el, binding) {
      registerRecord(el, binding.value);
    },
    unmounted(el) {
      unregisterRecord(el);
    },
  };

  /**
   * 容器级作用域：子元素里的 `v-tool` 自动继承，无需逐个写 `scope`。
   * 同时为该区域自动生成两个「探索动作」：
   *   pageelf_reveal_<id> —— 页面不在这个区域时，把页面滚过去；
   *   pageelf_scroll_<id> —— 区域内还有没展示的条目时，滚动容器看更多。
   * 二者都是 read，且只在需要时出现（动态 isAvailable）。
   */
  function installScope(el: Element, value: ScopeValue): () => void {
    const { id, label = id } = normalizeScope(value);
    const revealId = `pageelf_reveal_${slug(id)}`;
    const scrollId = `pageelf_scroll_${slug(id)}`;
    const disposers: Array<() => void> = [];

    disposers.push(scopes.declare(el, { id, label }));
    disposers.push(registry.declareScope({ id, label, explore: [revealId, scrollId] }));

    disposers.push(
      registry.bind({
        descriptor: {
          id: revealId,
          primitive: "scroll",
          description: `把页面滚动到「${label}」区域（该区域当前不在视口内时使用）`,
          kind: "read",
        },
        isAvailable: () =>
          scopes.isScopeInView(id) ? { available: false, reason: `「${label}」区域当前已经在视口内，不用滚动` } : true,
        run: async () => {
          if (typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "center", behavior: "smooth" });
        },
      }),
    );

    disposers.push(
      registry.bind({
        descriptor: {
          id: scrollId,
          primitive: "scroll",
          description: `滚动「${label}」区域，查看还没展示出来的内容`,
          kind: "read",
          params: {
            type: "object",
            properties: {
              direction: {
                type: "string",
                enum: ["next", "prev"],
                description: "滚动方向，默认 next（向后 / 向下）",
              },
            },
            required: [],
          },
        },
        isAvailable: () => {
          if (!scopes.isScopeInView(id)) return { available: false, reason: `「${label}」区域当前不在视口内，先把它滚进来` };
          if (!scopes.hasMore(id)) return { available: false, reason: `「${label}」区域的内容已经全部展示出来了` };
          return true;
        },
        run: async (args) => {
          const direction = args.direction === "prev" ? -1 : 1;
          const container = el as HTMLElement;
          const step = container.clientHeight || 300;
          if (typeof container.scrollBy === "function") {
            container.scrollBy({ top: direction * step * 0.9, behavior: "smooth" });
          }
        },
      }),
    );

    return () => unbindAll(disposers);
  }

  const scopeDirective: Directive<HTMLElement, ScopeValue> = {
    // created 先于子元素 mounted：把标记写进 DOM，后代 v-tool 才继承得到
    created(el, binding) {
      el.setAttribute("data-pageelf-scope", normalizeScope(binding.value).id);
    },
    mounted(el, binding) {
      scopeStates.set(el, { signature: scopeSignature(binding.value), unbind: installScope(el, binding.value) });
    },
    updated(el, binding) {
      if (scopeStates.get(el)?.signature !== scopeSignature(binding.value)) {
        scopeStates.get(el)?.unbind();
        scopeStates.set(el, { signature: scopeSignature(binding.value), unbind: installScope(el, binding.value) });
      }
    },
    unmounted(el) {
      scopeStates.get(el)?.unbind();
      scopeStates.delete(el);
      el.removeAttribute("data-pageelf-scope");
    },
  };

  const instance: PageelfElement = {
    registry,
    scopes,
    ...(pageelfOptions.agent ? { agent: pageelfOptions.agent } : {}),
    plugin: {
      install(app: App) {
        app.directive("tool", toolDirective);
        app.directive("record", recordDirective);
        app.directive("scope", scopeDirective);
        app.provide(PAGEELF_KEY, instance);
      },
    },
    setActiveScopes(scopes_) {
      registry.setActiveScopes(scopes_);
    },
  };
  return instance;
}

function unbindAll(unbinds: Array<() => void>): void {
  for (const unbind of unbinds) unbind();
}
