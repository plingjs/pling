import { inject, type App, type Directive, type InjectionKey } from "vue";
import { createRegistry, type Registry } from "../core/registry";
import type { ActionDescriptor, Kind, Primitive } from "../core/types";
import { isActionable, performPrimitive } from "../adapters/dom";

export interface ToolOptions {
  /** 给 agent 的说明（必填）：这个元素是什么、做什么 */
  desc: string;
  /** 稳定 id；列表项建议显式传入，否则自动生成 */
  id?: string;
  /** 风险等级，默认 write（fail-closed） */
  kind?: Kind;
  /** 覆盖动作类型推断（默认：表单输入→type，其余→click） */
  action?: "click" | "fill";
  /** 可选：注入行为，保证触发（自定义组件 / DOM 模拟不可靠时用） */
  run?: (value?: unknown) => void;
}

export interface PageelfElement {
  registry: Registry;
  plugin: { install(app: App): void };
}

export const PAGEELF_KEY: InjectionKey<PageelfElement> = Symbol("pageelf");

/** 在组件里取到当前应用的 pageelf（含 registry） */
export function usePageelf(): PageelfElement {
  const found = inject(PAGEELF_KEY, null);
  if (!found) throw new Error("pageelf: 请先在应用上 app.use(pageelf.plugin)");
  return found;
}

interface Registered {
  id: string;
  desc: string;
  kind: Kind | undefined;
  unbind: () => void;
}

const states = new WeakMap<Element, Registered>();
let autoId = 0;

function inferPrimitive(el: Element, options: ToolOptions): Primitive {
  if (options.action === "click") return "click";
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
 * 元素级工具：把 `v-tool` 声明登记成一个 action。
 * 执行默认走 DOM 模拟（该元素本来就有原生绑定）；给了 `run` 则走注入。
 * 用法与 `@click` 并肩：
 *   <button @click="add" v-tool="{ desc: '新增一条待办' }">添加</button>
 */
export function createPageelf(registry: Registry = createRegistry()): PageelfElement {
  function unregister(el: Element): void {
    const state = states.get(el);
    if (state) {
      state.unbind();
      states.delete(el);
    }
  }

  function register(el: Element, options: ToolOptions): void {
    unregister(el);
    const id = options.id ?? `tool_${++autoId}`;
    const primitive = inferPrimitive(el, options);
    const descriptor: ActionDescriptor = {
      id,
      primitive,
      description: options.desc,
      kind: options.kind,
    };
    const unbind = registry.bind({
      descriptor,
      isAvailable: () => isActionable(el),
      run: async (args) => {
        if (options.run) {
          options.run(primitive === "click" ? undefined : (args.text ?? args.value));
          return;
        }
        performPrimitive(el, primitive, args);
      },
    });
    states.set(el, { id, desc: options.desc, kind: options.kind, unbind });
  }

  const directive: Directive<HTMLElement, ToolOptions> = {
    mounted(el, binding) {
      register(el, binding.value);
    },
    updated(el, binding) {
      const state = states.get(el);
      const nextId = binding.value.id ?? state?.id;
      const changed = !state || nextId !== state.id || binding.value.desc !== state.desc || binding.value.kind !== state.kind;
      if (changed) register(el, binding.value);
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
  };
  return instance;
}
