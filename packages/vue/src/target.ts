import type { Fidelity, Primitive } from "@pageelf/core";

/**
 * 动作目标解析 —— 007 的核心。
 *
 * 问题：`v-tool` 写在自定义组件上时，指令落在组件的**根元素**上。如果根元素是包装 `<div>`、
 * 真正的处理器在内层 `<button>`，DOM 模拟（`el.click()`）会冒泡上去没人接——
 * 动作「执行成功」但没有任何效果。这是 UI 组件库场景下最普遍的一类静默失败。
 *
 * 解法：注册期就为每个绑定算出「这个原语到底该作用在谁身上」：
 *
 *   1. 显式 run          → 注入，不用找目标
 *   2. 显式 fidelity     → 开发者的选择，尊重（不再自动找）
 *   3. 显式 target 选择器 → 按选择器在内层找
 *   4. 声明元素本身就是原生可交互元素 → 用它
 *   5. 内层恰好有一个匹配该原语的原生元素 → 自动定位（fidelity = auto）
 *   6. 0 个 / 多个候选    → 交给开发者（告警 + 保持 low）
 *
 * 注意「匹配该原语」：点按钮和填输入框要找的是不同的东西，所以候选选择器按原语区分。
 */

/** 每个原语「由谁执行」——决定自动定位时在内层找什么样的元素 */
const CANDIDATE_SELECTORS: Record<Primitive, string[]> = {
  click: [
    "button",
    "a[href]",
    "summary",
    "input[type=checkbox]",
    "input[type=radio]",
    '[role="button"]',
    "[tabindex]",
  ],
  type: [
    "input:not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button])",
    "textarea",
    '[contenteditable="true"]',
    '[contenteditable=""]',
  ],
  select: ["select"],
  press: ["input", "textarea", '[contenteditable="true"]'],
  navigate: ["a[href]"],
  scroll: [],
};

const NATIVE_TAGS = new Set(["BUTTON", "INPUT", "SELECT", "TEXTAREA", "OPTION", "SUMMARY"]);

/** 声明元素本身是不是「原生可交互」——是的话 DOM 模拟就可靠 */
export function isNativeInteractive(el: Element): boolean {
  const tag = el.tagName;
  if (tag === "A") return el.hasAttribute("href");
  if (NATIVE_TAGS.has(tag)) return true;
  return el.hasAttribute("contenteditable");
}

export type TargetReason =
  | "injected" // 给了 run，注入执行
  | "declared" // 显式 fidelity 或显式 target 选择器
  | "native" // 声明元素本身是原生可交互元素
  | "auto" // 自动定位到内层唯一的原生元素
  | "unresolved" // 没有可用的目标
  | "ambiguous" // 候选不唯一
  | "target-missing"; // 显式 target 选择器没查到

export interface TargetResolution {
  /** 原语实际作用在谁身上 */
  element: Element;
  fidelity: Fidelity;
  reason: TargetReason;
  /** ambiguous 时的候选数量 */
  candidates: number;
}

export interface TargetOptions {
  hasInjectedRun: boolean;
  declaredFidelity?: Fidelity;
  /** 显式 CSS 选择器（在声明元素内部查找） */
  target?: string;
  /** 关掉自动定位（默认开启） */
  autoTarget?: boolean;
}

export function resolveTarget(el: Element, primitive: Primitive, options: TargetOptions): TargetResolution {
  const base = { element: el, candidates: 0 };

  if (options.hasInjectedRun) return { ...base, fidelity: "high", reason: "injected" };

  // 显式声明了保真度 = 开发者已经表过态，不再替他猜
  if (options.declaredFidelity) return { ...base, fidelity: options.declaredFidelity, reason: "declared" };

  if (options.target) {
    const found = el.querySelector(options.target);
    return found
      ? { element: found, fidelity: "high", reason: "declared", candidates: 1 }
      : { ...base, fidelity: "low", reason: "target-missing" };
  }

  if (isNativeInteractive(el)) return { ...base, fidelity: "high", reason: "native" };

  if (options.autoTarget === false) return { ...base, fidelity: "low", reason: "unresolved" };

  const selector = CANDIDATE_SELECTORS[primitive];
  if (!selector.length) return { ...base, fidelity: "low", reason: "unresolved" };

  const found = el.querySelectorAll(selector.join(","));
  if (found.length === 1) return { element: found[0]!, fidelity: "auto", reason: "auto", candidates: 1 };
  if (found.length === 0) return { ...base, fidelity: "low", reason: "unresolved" };
  return { ...base, fidelity: "low", reason: "ambiguous", candidates: found.length };
}

/** 生成给开发者的告警文案（只在需要人工介入时才有话可说） */
export function targetWarning(
  actionId: string,
  tagName: string,
  primitive: Primitive,
  resolution: TargetResolution,
): string | null {
  const fixRun = `  修法一（就近注入）：v-tool="{ id: '${actionId}', desc: '…', run: 你的处理函数 }"`;
  const fixTarget = `  修法二（指定目标）：v-tool="{ id: '${actionId}', desc: '…', target: 'CSS 选择器' }"`;

  switch (resolution.reason) {
    case "unresolved":
      return (
        `[pageelf] 动作 "${actionId}" 注册在 <${tagName}> 上，既不是原生可交互元素，内层也没有找到能执行 ${primitive} 的原生元素。\n` +
        `  现在只能对 <${tagName}> 做 DOM 模拟，多半不会生效。\n${fixRun}\n${fixTarget}`
      );
    case "ambiguous":
      return (
        `[pageelf] 动作 "${actionId}"（<${tagName}>）内层找到 ${resolution.candidates} 个候选元素，无法确定动作目标。\n` +
        `  请显式指定其中之一，否则动作会作用在 <${tagName}> 上、多半不生效。\n${fixTarget}\n${fixRun}`
      );
    case "target-missing":
      return (
        `[pageelf] 动作 "${actionId}"（<${tagName}>）的 target 选择器没匹配到任何元素。\n` +
        `  动作已退化为对 <${tagName}> 做 DOM 模拟。检查选择器是否写错，或元素是否还没渲染。`
      );
    default:
      return null;
  }
}
