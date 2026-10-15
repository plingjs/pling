import { inject, type App, type Directive, type InjectionKey } from "vue";
import { isActionable, performPrimitive } from "../adapters/dom";
import { createRegistry, type Registry } from "../core/registry";
import type { ActionDescriptor, Fidelity, Kind, Primitive } from "../core/types";

export interface ToolOptions {
  /** 给 agent 的说明（必填）：这个元素是什么、做什么 */
  desc: string;
  /** 稳定 id；列表项建议显式传入，否则自动生成 */
  id?: string;
  /** 风险等级，默认 write（fail-closed） */
  kind?: Kind;
  /** 覆盖动作类型推断（默认：表单输入→type，其余→click） */
  action?: "click" | "fill" | "select" | "press";
  /** action: "press" 时按哪个键，默认 Enter */
  key?: string;
  /** 作用域：列表 / 区域裁剪用。省略 = 全局动作 */
  scope?: string;
  /** 覆盖保真度推断 */
  fidelity?: Fidelity;
  /** 可选：注入行为，保证触发（自定义组件 / DOM 模拟不可靠时用） */
  run?: (value?: unknown) => void;
}

export interface PageelfElement {
  registry: Registry;
  plugin: { install(app: App): void };
  /** 声明"当前活跃的作用域"；不在其中、且非全局的动作会被裁剪 */
  setActiveScopes(scopes: Iterable<string>): void;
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
let autoId = 0;

/** 原生可交互元素 —— DOM 模拟可靠，保真度高 */
const NATIVE_TAGS = new Set(["BUTTON", "A", "INPUT", "TEXTAREA", "SELECT", "OPTION", "SUMMARY"]);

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
 * 保真度推断（对应 cases/002 实验结论）：
 *   给了 run        → high（注入，保证触发）
 *   原生可交互元素  → high（DOM 模拟可靠）
 *   其余（自定义组件根元素）→ low（DOM 模拟可能不生效）
 */
function inferFidelity(el: Element, options: ToolOptions): Fidelity {
  if (options.fidelity) return options.fidelity;
  if (options.run) return "high";
  return NATIVE_TAGS.has(el.tagName) ? "high" : "low";
}

function toArray(value: ToolOptions | ToolOptions[]): ToolOptions[] {
  return Array.isArray(value) ? value : [value];
}

/** 只取声明性字段做签名（忽略 run，避免内联函数导致每次渲染都重注册） */
function signatureOf(values: ToolOptions[]): string {
  return JSON.stringify(values.map((v) => [v.id, v.desc, v.kind, v.action, v.key, v.scope, v.fidelity]));
}

const NATIVE_RUN_VALUE: Partial<Record<Primitive, (args: Record<string, unknown>) => unknown>> = {
  type: (args) => args.text,
  select: (args) => args.value,
  press: (args) => args.key,
};

/**
 * 元素级工具：把 `v-tool` 声明登记成 action（一个元素可挂多个）。
 * 执行默认走 DOM 模拟；给了 `run` 则走注入。
 */
export function createPageelf(registry: Registry = createRegistry()): PageelfElement {
  function unregister(el: Element): void {
    const state = states.get(el);
    if (state) {
      state.unbind();
      states.delete(el);
    }
  }

  function register(el: Element, raw: ToolOptions | ToolOptions[]): void {
    unregister(el);
    const values = toArray(raw);
    const unbinds = values.map((options) => {
      const id = options.id ?? `tool_${++autoId}`;
      const primitive = inferPrimitive(el, options);
      const descriptor: ActionDescriptor = {
        id,
        primitive,
        description: options.desc,
        kind: options.kind,
        scope: options.scope,
        fidelity: inferFidelity(el, options),
      };
      return registry.bind({
        descriptor,
        isAvailable: () => isActionable(el),
        run: async (args) => {
          if (options.run) {
            const pick = NATIVE_RUN_VALUE[primitive];
            options.run(primitive === "click" ? undefined : pick?.(args));
            return;
          }
          performPrimitive(el, primitive, primitive === "press" ? { key: options.key ?? "Enter", ...args } : args);
        },
      });
    });
    states.set(el, {
      signature: signatureOf(values),
      unbind: () => unbindAll(unbinds),
    });
  }

  const directive: Directive<HTMLElement, ToolOptions | ToolOptions[]> = {
    mounted(el, binding) {
      register(el, binding.value);
    },
    updated(el, binding) {
      if (states.get(el)?.signature !== signatureOf(toArray(binding.value))) {
        register(el, binding.value);
      }
    },
    unmounted(el) {
      unregister(el);
    },
  };

  const instance: PageelfElement = {
    registry,
    plugin: {
      install(app: App) {
        app.directive("tool", directive);
        app.provide(PAGEELF_KEY, instance);
      },
    },
    setActiveScopes(scopes) {
      registry.setActiveScopes(scopes);
    },
  };
  return instance;
}

function unbindAll(unbinds: Array<() => void>): void {
  for (const unbind of unbinds) unbind();
}
