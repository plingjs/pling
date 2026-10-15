import { inject, onBeforeUnmount, onMounted, type App, type InjectionKey, type Ref } from "vue";
import { createRegistry, type Registry } from "../core/registry";
import type { ActionDescriptor } from "../core/types";
import { isActionable, performPrimitive } from "./dom";

const PAGEELF_KEY: InjectionKey<Registry> = Symbol("pageelf");

export interface PageelfVue {
  registry: Registry;
  plugin: { install(app: App): void };
  /** 把一个元素声明成可被 Agent 操作的动作（随组件生命周期注册 / 注销） */
  useAgentAction(elRef: Ref<Element | null>, descriptor: ActionDescriptor): void;
  /** 暴露一份响应式状态给 Agent 读取 */
  useAgentState(key: string, read: () => unknown, description?: string): void;
}

/**
 * 创建 Vue 版 pageelf。
 * 适配器的职责：把 Vue 的「挂载 / 卸载」「响应式」「元素 ref」翻译成 core 的 Adapter 契约。
 * core 完全不认识 Vue。
 */
export function createPageelfVue(registry: Registry = createRegistry()): PageelfVue {
  function useRegistry(): Registry {
    const reg = inject(PAGEELF_KEY, null);
    if (!reg) throw new Error("pageelf: 请先在应用上 app.use(pageelf.plugin)");
    return reg;
  }

  function useAgentAction(elRef: Ref<Element | null>, descriptor: ActionDescriptor): void {
    const reg = useRegistry();
    let unbind: (() => void) | null = null;

    onMounted(() => {
      unbind = reg.bind({
        descriptor,
        isAvailable: () => (elRef.value ? isActionable(elRef.value) : false),
        run: async (args) => {
          const el = elRef.value;
          if (!el) throw new Error(`元素已卸载: ${descriptor.id}`);
          performPrimitive(el, descriptor.primitive, args);
        },
      });
    });

    onBeforeUnmount(() => {
      unbind?.();
      unbind = null;
    });
  }

  function useAgentState(key: string, read: () => unknown, description?: string): void {
    const reg = useRegistry();
    let off: (() => void) | null = null;

    onMounted(() => {
      off = reg.expose({ key, description, read });
    });

    onBeforeUnmount(() => {
      off?.();
      off = null;
    });
  }

  return {
    registry,
    plugin: {
      install(app: App) {
        app.provide(PAGEELF_KEY, registry);
      },
    },
    useAgentAction,
    useAgentState,
  };
}
