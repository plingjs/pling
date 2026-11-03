import { inject, provide, type InjectionKey } from "vue";
import type { Todos } from "../todos";

/** 视图层只认这套接口；Pinia / Vuex 谁来实现都可以。 */
export const TODOS_KEY: InjectionKey<Todos> = Symbol("todos");

export function provideTodos(todos: Todos): Todos {
  provide(TODOS_KEY, todos);
  return todos;
}

export function useTodos(): Todos {
  const found = inject(TODOS_KEY, null);
  if (!found) throw new Error("useTodos(): 请先在上层调用 provideTodos()");
  return found;
}
