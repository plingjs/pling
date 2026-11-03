import { computed } from "vue";
import { createStore } from "vuex";
import type { Filter, Priority, Todo } from "../types";
import { countTodos, nextTodo, seedTodos, visibleTodos, type Todos } from "../todos";

export interface TodoVuexState {
  items: Todo[];
  query: string;
  filter: Filter;
  draft: string;
  draftPriority: Priority;
  editingId: string | null;
  editingText: string;
}

/** 经典 Vuex 4 store：state / getters / mutations 都是项目原本的写法。 */
export function createTodoVuexStore() {
  return createStore<TodoVuexState>({
    state: () => ({
      items: seedTodos(),
      query: "",
      filter: "all",
      draft: "",
      draftPriority: "normal",
      editingId: null,
      editingText: "",
    }),
    getters: {
      visible: (state) => visibleTodos(state.items, state.query, state.filter),
      counts: (state) => countTodos(state.items),
      allDone: (state) => state.items.length > 0 && state.items.every((todo) => todo.done),
      isFiltered: (state) => state.filter !== "all" || state.query.trim() !== "",
    },
    mutations: {
      setItems(state, items: Todo[]) {
        state.items = items;
      },
      setQuery(state, query: string) {
        state.query = query;
      },
      setFilter(state, filter: Filter) {
        state.filter = filter;
      },
      setDraft(state, draft: string) {
        state.draft = draft;
      },
      setDraftPriority(state, priority: Priority) {
        state.draftPriority = priority;
      },
      setEditing(state, payload: { id: string | null; text: string }) {
        state.editingId = payload.id;
        state.editingText = payload.text;
      },
      setAllDone(state, done: boolean) {
        for (const todo of state.items) todo.done = done;
      },
    },
  });
}

export type TodoVuexStore = ReturnType<typeof createTodoVuexStore>;

/** Vuex 版适配：state 用 computed 读，写操作走 mutation；视图层看到的对象与 Pinia 完全一致。 */
export function vuexTodos(store: TodoVuexStore): Todos {
  const state = computed(() => store.state);
  const getters = computed(() => store.getters);

  const items = computed(() => state.value.items);
  const query = computed({ get: () => state.value.query, set: (value: string) => store.commit("setQuery", value) });
  const filter = computed(() => state.value.filter);
  const draft = computed({ get: () => state.value.draft, set: (value: string) => store.commit("setDraft", value) });
  const draftPriority = computed({
    get: () => state.value.draftPriority,
    set: (value: Priority) => store.commit("setDraftPriority", value),
  });
  const editingId = computed(() => state.value.editingId);
  const editingText = computed({
    get: () => state.value.editingText,
    set: (value: string) => store.commit("setEditing", { id: state.value.editingId, text: value }),
  });

  const visible = computed(() => getters.value.visible as Todo[]);
  const counts = computed(() => getters.value.counts as ReturnType<typeof countTodos>);
  const allDone = computed(() => getters.value.allDone as boolean);
  const isFiltered = computed(() => getters.value.isFiltered as boolean);

  function add(text: string = draft.value, priority: Priority = draftPriority.value): Todo | null {
    if (!text.trim()) return null;
    const todo = nextTodo(items.value, text, priority);
    store.commit("setItems", [todo, ...items.value]);
    store.commit("setDraft", "");
    return todo;
  }

  function remove(id: string): boolean {
    const before = items.value.length;
    store.commit("setItems", items.value.filter((todo) => todo.id !== id));
    if (editingId.value === id) cancelEdit();
    return items.value.length < before;
  }

  function toggle(id: string, done?: boolean): void {
    store.commit(
      "setItems",
      items.value.map((todo) => (todo.id === id ? { ...todo, done: done ?? !todo.done } : todo)),
    );
  }

  function setPriority(id: string, priority: Priority): void {
    store.commit(
      "setItems",
      items.value.map((todo) => (todo.id === id ? { ...todo, priority } : todo)),
    );
  }

  function updateText(id: string, text: string): boolean {
    const value = text.trim();
    if (!value || !items.value.some((todo) => todo.id === id)) return false;
    store.commit(
      "setItems",
      items.value.map((todo) => (todo.id === id ? { ...todo, text: value } : todo)),
    );
    return true;
  }

  function toggleAll(done?: boolean): void {
    store.commit("setAllDone", done ?? !allDone.value);
  }

  function clearCompleted(): number {
    const before = items.value.length;
    store.commit("setItems", items.value.filter((todo) => !todo.done));
    return before - items.value.length;
  }

  function startEdit(id: string): void {
    const todo = items.value.find((item) => item.id === id);
    if (todo) store.commit("setEditing", { id, text: todo.text });
  }

  function commitEdit(): boolean {
    if (!editingId.value) return false;
    const ok = updateText(editingId.value, editingText.value);
    cancelEdit();
    return ok;
  }

  function cancelEdit(): void {
    store.commit("setEditing", { id: null, text: "" });
  }

  function setFilter(value: Filter): void {
    store.commit("setFilter", value);
  }

  function setQuery(value: string): void {
    store.commit("setQuery", value);
  }

  function reset(): void {
    store.commit("setItems", seedTodos());
    store.commit("setQuery", "");
    store.commit("setFilter", "all");
    store.commit("setDraft", "");
    store.commit("setDraftPriority", "normal");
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
}
