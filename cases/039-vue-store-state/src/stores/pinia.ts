import { computed, ref } from "vue";
import { defineStore, storeToRefs } from "pinia";
import type { Filter, Priority, Todo } from "../types";
import { countTodos, nextTodo, seedTodos, visibleTodos, type Todos } from "../todos";

/** 普通 Pinia setup store：业务写法不需要为 Pling 做任何特殊处理。 */
export const useTodoPiniaStore = defineStore("todo-pinia", () => {
  const items = ref<Todo[]>(seedTodos());
  const query = ref("");
  const filter = ref<Filter>("all");
  const draft = ref("");
  const draftPriority = ref<Priority>("normal");
  const editingId = ref<string | null>(null);
  const editingText = ref("");

  const visible = computed(() => visibleTodos(items.value, query.value, filter.value));
  const counts = computed(() => countTodos(items.value));
  const allDone = computed(() => items.value.length > 0 && items.value.every((todo) => todo.done));
  const isFiltered = computed(() => filter.value !== "all" || query.value.trim() !== "");

  function add(text: string = draft.value, priority: Priority = draftPriority.value): Todo | null {
    if (!text.trim()) return null;
    const todo = nextTodo(items.value, text, priority);
    items.value = [todo, ...items.value];
    draft.value = "";
    return todo;
  }

  function remove(id: string): boolean {
    const before = items.value.length;
    items.value = items.value.filter((todo) => todo.id !== id);
    if (editingId.value === id) cancelEdit();
    return items.value.length < before;
  }

  function toggle(id: string, done?: boolean): void {
    const todo = items.value.find((item) => item.id === id);
    if (todo) todo.done = done ?? !todo.done;
  }

  function setPriority(id: string, priority: Priority): void {
    const todo = items.value.find((item) => item.id === id);
    if (todo) todo.priority = priority;
  }

  function updateText(id: string, text: string): boolean {
    const value = text.trim();
    const todo = items.value.find((item) => item.id === id);
    if (!todo || !value) return false;
    todo.text = value;
    return true;
  }

  function toggleAll(done?: boolean): void {
    const next = done ?? !allDone.value;
    for (const todo of items.value) todo.done = next;
  }

  function clearCompleted(): number {
    const before = items.value.length;
    items.value = items.value.filter((todo) => !todo.done);
    return before - items.value.length;
  }

  function startEdit(id: string): void {
    const todo = items.value.find((item) => item.id === id);
    if (!todo) return;
    editingId.value = id;
    editingText.value = todo.text;
  }

  function commitEdit(): boolean {
    if (!editingId.value) return false;
    const ok = updateText(editingId.value, editingText.value);
    cancelEdit();
    return ok;
  }

  function cancelEdit(): void {
    editingId.value = null;
    editingText.value = "";
  }

  function setFilter(value: Filter): void {
    filter.value = value;
  }

  function setQuery(value: string): void {
    query.value = value;
  }

  function reset(): void {
    items.value = seedTodos();
    query.value = "";
    filter.value = "all";
    draft.value = "";
    draftPriority.value = "normal";
    cancelEdit();
  }

  return {
    items,
    query,
    filter,
    draft,
    draftPriority,
    editingId,
    editingText,
    visible,
    counts,
    allDone,
    isFiltered,
    add,
    remove,
    toggle,
    setPriority,
    updateText,
    toggleAll,
    clearCompleted,
    startEdit,
    commitEdit,
    cancelEdit,
    setFilter,
    setQuery,
    reset,
  };
});

/** 唯一需要新增的适配：把 store 的 refs / getters 映射成视图层认识的 Todos。 */
export function piniaTodos(store: ReturnType<typeof useTodoPiniaStore>): Todos {
  const refs = storeToRefs(store);
  return {
    items: refs.items,
    query: refs.query,
    filter: refs.filter,
    draft: refs.draft,
    draftPriority: refs.draftPriority,
    editingId: refs.editingId,
    editingText: refs.editingText,
    visible: refs.visible,
    counts: refs.counts,
    allDone: refs.allDone,
    isFiltered: refs.isFiltered,
    add: store.add,
    remove: store.remove,
    toggle: store.toggle,
    setPriority: store.setPriority,
    updateText: store.updateText,
    toggleAll: store.toggleAll,
    clearCompleted: store.clearCompleted,
    startEdit: store.startEdit,
    commitEdit: store.commitEdit,
    cancelEdit: store.cancelEdit,
    setFilter: store.setFilter,
    setQuery: store.setQuery,
    reset: store.reset,
  };
}
