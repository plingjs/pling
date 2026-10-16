/**
 * pageelf core · 类型契约（框架无关）
 *
 * 这里定义 core 唯一认识的一套接口。React / Vue / 原生适配器的职责，
 * 就是把各自框架的「挂载 / 卸载」「响应式」「元素 ref」翻译成这套接口。
 * 本文件（以及整个 core/）不允许出现任何框架概念。
 */

/** 风险等级：声明期静态标注，可审计（对应参考实现的 Kind） */
export type Kind = "read" | "write" | "danger";

/** 风险等级的严格程度，用于取「下限」 */
export const KIND_ORDER: Record<Kind, number> = { read: 0, write: 1, danger: 2 };

/** UI 原语：固定动词表。原语决定执行方式与参数形状。 */
export type Primitive = "click" | "type" | "select" | "scroll" | "navigate" | "press";

/** 每个原语的 kind 下限（绑定的声明不得低于它） */
export const PRIMITIVE_KIND_FLOOR: Record<Primitive, Kind> = {
  click: "write",
  type: "write",
  select: "write",
  scroll: "read",
  navigate: "read",
  press: "write",
};

/**
 * 触发保真度 —— 回答「这个动作有多可信」，本质是**谁为它背书**：
 *
 *   high —— 有保证。开发者给了 run（注入），或声明元素本身就是原生可交互元素（DOM 模拟可靠）
 *   auto —— 框架自动把目标定位到了内层唯一的原生元素（大概率对，但没有开发者背书）
 *   low  —— 没有任何保证。只能对声明元素做 DOM 模拟，可能不生效（见 cases/002 实验结论）
 */
export type Fidelity = "high" | "auto" | "low";

/** 极简 JSON Schema 片段（参数协议） */
export interface JsonSchema {
  type: "object";
  properties?: Record<string, unknown>;
  required?: string[];
}

/** 对模型可见的「能力单元」：由 Binding 投影而来 */
export interface ActionDescriptor {
  /** 稳定 id，模型调用时使用 */
  id: string;
  primitive: Primitive;
  /** 自然语言语义：这个元素是什么、做什么（喂给模型的提示工程所在） */
  description: string;
  /** 风险等级。fail-closed：省略视为 write。 */
  kind?: Kind;
  /**
   * 确认策略覆盖（省略 = 按 `kind` 推导，见 `resolveApproval`）：
   *   `false`     我担保这个动作不用问（danger 也照此执行，dev 下会告警）
   *   `true`      要问（读操作也能标，比如「导出全量数据」）
   *   `"always"`  每次都问，且不给「总是允许」（把一个 write 提升到 danger 的强度）
   */
  confirm?: boolean | "always";
  /** 参数 schema 扩展（原语自带基础形状，这里补充约束 / 说明） */
  params?: JsonSchema;
  /** 作用域：用于裁剪（列表 / 区域）。省略 = 全局动作，始终暴露。 */
  scope?: string;
  /** 触发保真度；省略视为 high */
  fidelity?: Fidelity;
}

/** 运行时绑定：一个被声明可交互的元素实例 */
export interface Binding {
  descriptor: ActionDescriptor;
  /** 元素此刻是否可用（已挂载 / 未 disabled / 可见 / 业务前置条件满足）——对应执行流水线第 5 步 */
  isAvailable(): Availability;
  /**
   * 元素此刻是否落在「可见区域」内（视口 / 滚动容器）。
   * 省略 = 不参与可见性裁剪；返回 false 时该动作不进快照（但仍然计入 total）。
   */
  isVisible?(): boolean;
  /**
   * 动态解析作用域（容器自动继承用）。优先于 `descriptor.scope`。
   * 存在的原因：Vue 指令的 mounted 是「子先于父」，作用域只能延迟解析。
   */
  resolveScope?(): string | undefined;
  /** 执行原语（真实 DOM 操作由适配器实现） */
  run(args: Record<string, unknown>): Promise<void>;
}

/** 状态暴露（读）：响应式、按需计算，与 Action 并列 */
export interface StateExposure {
  key: string;
  description?: string;
  read(): unknown;
}

/**
 * 记录（record）：页面上的**一行业务数据** —— `v-for` 的每一行。
 *
 * 为什么要有它（PERCEPTION-01 §4.2）：动作是**元素级**的，42 行列表就有 84 个行内动作，
 * 模型只看得到「能删 SO-1001」，看不到「SO-1001 的金额是 3200、状态是逾期」。
 * 把「行」升级成一等公民之后：
 *   读（字段）与写（行内动作）对称；动作可以按形状收敛成一条；
 *   模型能**基于数据判断**（「找出逾期且金额 > 3000 的」），而不是只能照着清单点。
 *
 * 和 `v-tool` 的关系：记录只解决**读**。它不产生任何可执行动作 ——
 * 读到的数据无法凭空造出一个按钮，所以「未注册不兜底」这条原则不受影响。
 */
export interface RecordDeclaration {
  /** 稳定 id（业务主键，如订单号）：模型按它引用这一行 */
  id: string;
  /** 面向模型的说明（如「订单 SO-1001」）；省略就没有额外说明 */
  label?: string;
  /**
   * 字段：读得到的业务数据。值会在快照组装时做有界序列化（见 `sanitizeState`）。
   *
   * 也可以传一个**函数**：快照组装时才读（适配器用它做「实时读 + 解包 ref」——
   * Vue 的 `ref` 套在普通对象里不会被自动解包，直接读会把 `{__v_isRef: true, …}` 喂给模型）。
   */
  fields?: Record<string, unknown> | (() => Record<string, unknown>);
  /** 所属作用域（与动作同一条裁剪链）：区域不活跃时，这一行的数据也不进快照 */
  scope?: string;
  /**
   * 动态解析作用域（容器自动继承用）。理由同 `Binding.resolveScope`：
   * Vue 指令的 mounted 是「子先于父」，作用域只能延迟解析。
   */
  resolveScope?(): string | undefined;
}

/**
 * 可用性判定结果：要么一个布尔，要么「不可用 + 为什么」。
 *
 * 带原因是刻意的：模型的世界观只有「动作清单」。
 * 一个按钮因为「没选中订单」而不能点，如果它只是从清单里消失，
 * 模型就会得出「这个页面没有这个功能」——这正是实测过的失败模式。
 * 有了原因，它就能先去做那个前置动作（选中 / 清空筛选 / 关掉弹窗）。
 */
export type Availability = boolean | { available: boolean; reason?: string };

/** 把两种写法归一成「有没有 + 为什么」 */
export function readAvailability(value: Availability): { available: boolean; reason?: string } {
  return typeof value === "boolean" ? { available: value } : value;
}

/**
 * 适配器契约 —— core 只认识这个接口。
 * React / Vue 适配器把框架的生命周期 / 响应式 / ref 翻译成它。
 */
export interface Adapter {
  /** 绑定一个元素，返回解绑函数（随组件卸载调用） */
  bind(binding: Binding): () => void;
  /** 暴露一份状态，返回取消暴露函数 */
  expose(exposure: StateExposure): () => void;
  /** 可选：订阅「世界变了」信号（如路由变化），core 据此作废快照 */
  onInvalidate?(listener: () => void): () => void;
}

/** 合并风险等级：最终 kind = max(原语下限, 声明值)；省略声明按 fail-closed 视为 write */
export function resolveKind(primitive: Primitive, declared?: Kind): Kind {
  const floor = PRIMITIVE_KIND_FLOOR[primitive];
  const value = declared ?? "write";
  return KIND_ORDER[value] >= KIND_ORDER[floor] ? value : floor;
}

/**
 * 确认策略 —— 「这个动作执行前要不要人点头」，只有三档：
 *
 *   none         不问，直接执行
 *   ask          要问；用户答过「总是允许」之后，本会话同形状的动作不再问
 *   ask-always   每次都问，不给「总是允许」
 *
 * 由「声明里的 `confirm` + 风险等级」解析而来，**policy 只认这一个字段**：
 * `confirm` 是显式覆盖，省略则按 `kind` 推导（fail-closed）——
 * 漏标一个危险操作最多是多问几次，绝不会静默执行。
 */
export type Approval = "none" | "ask" | "ask-always";

/**
 * 没写 `confirm` 的动作默认怎么办 —— 应用可以在配置里选（`VITE_AGENT_DEFAULT_APPROVAL`，
 * 或 `createPageelf({ agent: { config: { defaultApproval } } })`）：
 *
 *   "danger"  （默认）只有 `danger` 才问：read / write 直接执行，不打断用户
 *   "kind"    按风险等级，保守：read 不问 / write 要问 / danger 每次都问
 *             （适合「页面上的写操作都是可逆的小动作、不想被反复打断」的应用；
 *              代价是漏标一个破坏性动作就会静默执行 —— 那就用 `confirm: true` 标回来）
 *
 * 无论选哪个：`confirm` 永远优先，`danger` 永远每次都问。
 */
export type DefaultApproval = "danger" | "kind";

export function resolveApproval(
  kind: Kind,
  confirm?: boolean | "always",
  fallback: DefaultApproval = "danger",
): Approval {
  if (confirm === false) return "none";
  if (confirm === "always") return "ask-always";
  if (confirm === true) return kind === "danger" ? "ask-always" : "ask";
  // danger 永远不给「总是允许」：只能更严不能更松
  if (kind === "danger") return "ask-always";
  if (fallback === "danger") return "none";
  return kind === "read" ? "none" : "ask";
}
