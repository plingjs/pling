import { computed, inject, provide, ref, watch, type InjectionKey } from "vue";
import { write } from "../api/backend";
import type { Filter, Priority, Todo } from "../types";

// 本地 state 的 Todo 应用（不依赖 Pinia / Vuex）。
//
// `createTodos()` 是个纯工厂：给它初始数据，它给你一坨响应式状态和动作。
// 好处是测试可以直接 `createTodos({ initial, persist: false })`，不用挂组件。
// 以后要换 Pinia，改的也只是这个文件 + 一处 provide —— 组件只认 `useTodos()`。

// 唯一一处与 018 不同的业务代码：key 换成自己的，免得两个 demo 在同一域名下串数据
const STORAGE_KEY = "pling:case-021:todos";

const SEED: Omit<Todo, "createdAt">[] = [
  { id: "t1", text: "读完《设计数据密集型应用》第 3 章", done: false, priority: "high" },
  { id: "t2", text: "把周报发给团队", done: true, priority: "normal" },
  { id: "t3", text: "评审支付接口设计", done: false, priority: "high" },
  { id: "t4", text: "给猫买猫粮", done: false, priority: "low" },
  { id: "t5", text: "预约牙医", done: false, priority: "normal" },
  { id: "t6", text: "退掉上个月多买的显示器支架", done: true, priority: "low" },
];

function seedTodos(): Todo[] {
  return SEED.map((todo, index) => ({ ...todo, createdAt: index }));
}

function readStored(): Todo[] | null {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as Todo[]) : null;
  } catch {
    return null;
  }
}

export interface TodosOptions {
  initial?: Todo[];
  /** 是否写 localStorage（测试里关掉，免得互相串） */
  persist?: boolean;
}

/**
 * 创建一个 todo 列表的完整状态机。
 *
 * 覆盖一个「完整版 todo」该有的动作：新增 / 勾选 / 编辑 / 删除 / 改优先级 / **排序** /
 * 全选 / 清除已完成 / 筛选 / 搜索 / 重置。
 *
 * **案例 021 唯一的业务改动**：所有**写**操作都走一次假后端（`src/api/backend.ts`），
 * 于是「点了」和「真的改了」之间隔了 400ms。这不是为了刁难框架 —— 真实页面本来就这样，
 * 只是前几版的 demo 恰好全是同步的，把这件事藏起来了。
 *
 * 唯一没走后端的是**排序**（`moveToIndex`）：拖动在本地立刻生效（乐观更新），
 * 这是交互该有的手感，也顺手说明「哪些操作要走接口」是业务自己的决定。
 */
export function createTodos(options: TodosOptions = {}) {
  const persist = options.persist ?? true;
  // 「重置」回到哪一份：显式传了 initial 就回它（测试用），否则回内置种子（演示数据）。
  // 注意不是回 localStorage 里读到的那份 —— 用户点「重置」想要的是干净的演示数据。
  const resetSource: Todo[] = options.initial ?? seedTodos();
  const items = ref<Todo[]>((options.initial ?? readStored() ?? seedTodos()).map((todo) => ({ ...todo })));

  const query = ref("");
  const filter = ref<Filter>("all");

  // 新增表单
  const draft = ref("");
  const draftPriority = ref<Priority>("normal");

  // 内联编辑：同一时刻只编辑一条
  const editingId = ref<string | null>(null);
  const editingText = ref("");

  /** 有几个写请求在飞（> 0 就是「提交中」）—— 纯业务读数，和 agent 无关 */
  const pending = ref(0);
  const busy = computed(() => pending.value > 0);

  /**
   * 最近一次「新增」的落地结果：每次发起新增时先清空，接口回来才写进去。
   *
   * 为什么值得有（021 的 `expect` 就靠它）：**成功判据要读业务状态，别去猜 DOM**。
   * 有了它，「这条待办真的加进去了吗」是一个可以直接问的问题，
   * 而不是「列表里有没有一条文案相同的」这种既可能误判（重名）又依赖渲染的说法。
   */
  const lastAdded = ref<Todo | null>(null);

  /** 所有写操作的统一入口：包一层「在飞计数」，再走一次假后端 */
  async function through<T>(work: () => T): Promise<T> {
    pending.value += 1;
    try {
      return await write(work);
    } finally {
      pending.value -= 1;
    }
  }

  // 新 id 接着已有编号往后排（t7、t8…），可读、也方便后面按 id 指人
  const maxSeq = (list: readonly Todo[]): number =>
    list.reduce((max, todo) => Math.max(max, Number(todo.id.replace(/\D/g, "")) || 0), 0);
  let seq = maxSeq(items.value);
  const nextId = (): string => `t${++seq}`;

  const visible = computed(() => {
    const keyword = query.value.trim().toLowerCase();
    return items.value.filter((todo) => {
      if (filter.value === "active" && todo.done) return false;
      if (filter.value === "completed" && !todo.done) return false;
      if (keyword && !todo.text.toLowerCase().includes(keyword)) return false;
      return true;
    });
  });

  const counts = computed(() => {
    let completed = 0;
    for (const todo of items.value) if (todo.done) completed += 1;
    return { total: items.value.length, completed, active: items.value.length - completed };
  });

  const allDone = computed(() => items.value.length > 0 && items.value.every((todo) => todo.done));
  const isFiltered = computed(() => filter.value !== "all" || query.value.trim() !== "");

  function add(text: string = draft.value, priority: Priority = draftPriority.value): Promise<Todo | null> {
    const value = text.trim();
    if (!value) return Promise.resolve(null);
    lastAdded.value = null;
    return through(() => {
      const todo: Todo = { id: nextId(), text: value, done: false, priority, createdAt: Date.now() };
      items.value = [todo, ...items.value];
      draft.value = "";
      lastAdded.value = todo;
      return todo;
    });
  }

  function remove(id: string): Promise<boolean> {
    return through(() => {
      const before = items.value.length;
      items.value = items.value.filter((todo) => todo.id !== id);
      if (editingId.value === id) cancelEdit();
      return items.value.length < before;
    });
  }

  function toggle(id: string, done?: boolean): Promise<void> {
    return through(() => {
      const todo = items.value.find((item) => item.id === id);
      if (todo) todo.done = done ?? !todo.done;
    });
  }

  /**
   * 把一条待办挪到指定**下标**（0 起，越界夹到范围内）。
   *
   * 这是「排序」唯一的实现：拖拽、以后的上移/下移按钮、agent 的 `reorder` 动作，
   * 调的都是它 —— 一条业务规则只写一遍，三种入口才不会各排各的。
   */
  function moveToIndex(id: string, index: number): boolean {
    const from = items.value.findIndex((todo) => todo.id === id);
    if (from < 0) return false;
    const to = Math.min(Math.max(Math.trunc(index), 0), items.value.length - 1);
    if (to === from) return false;
    const next = [...items.value];
    const [moved] = next.splice(from, 1);
    if (!moved) return false;
    next.splice(to, 0, moved);
    items.value = next;
    return true;
  }

  /**
   * 人话版的排序：`position` 从 **1** 开始（`1` = 最前面）。
   *
   * 为什么留这个 1-based 的口子：人和模型说的都是「排到第 1 位」「放到最后」，
   * 让 `-1` 这种下标到处漏出去的话，每个调用方都要自己 +1 / -1（迟早错一次）。
   */
  function moveTo(id: string, position: number): boolean {
    return moveToIndex(id, position - 1);
  }

  function setPriority(id: string, priority: Priority): Promise<void> {
    return through(() => {
      const todo = items.value.find((item) => item.id === id);
      if (todo) todo.priority = priority;
    });
  }

  function updateText(id: string, text: string): boolean {
    const value = text.trim();
    const todo = items.value.find((item) => item.id === id);
    if (!todo || !value) return false;
    todo.text = value;
    return true;
  }

  /** 全选 / 全部取消：一条没完成就全选，否则全取消 */
  function toggleAll(done?: boolean): Promise<void> {
    const next = done ?? !allDone.value;
    return through(() => {
      for (const todo of items.value) todo.done = next;
    });
  }

  function clearCompleted(): Promise<number> {
    return through(() => {
      const before = items.value.length;
      items.value = items.value.filter((todo) => !todo.done);
      return before - items.value.length;
    });
  }

  function startEdit(id: string): void {
    const todo = items.value.find((item) => item.id === id);
    if (!todo) return;
    editingId.value = id;
    editingText.value = todo.text;
  }

  function commitEdit(): Promise<boolean> {
    const id = editingId.value;
    if (!id) return Promise.resolve(false);
    const text = editingText.value;
    return through(() => {
      const ok = updateText(id, text);
      cancelEdit();
      return ok;
    });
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

  /** 回到初始状态（连同 localStorage 一起清掉） */
  function reset(): Promise<void> {
    return through(() => {
      items.value = resetSource.map((todo) => ({ ...todo }));
      query.value = "";
      filter.value = "all";
      draft.value = "";
      draftPriority.value = "normal";
      cancelEdit();
      seq = maxSeq(items.value);
      if (persist) writeStorage();
    });
  }

  function writeStorage(): void {
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, JSON.stringify(items.value));
    } catch {
      // 存储配额 / 隐私模式：静默降级，不影响页面
    }
  }

  if (persist) {
    watch(items, writeStorage, { deep: true });
  }

  return {
    items,
    pending,
    busy,
    lastAdded,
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
    moveTo,
    moveToIndex,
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

export type Todos = ReturnType<typeof createTodos>;

export const TODOS_KEY: InjectionKey<Todos> = Symbol("todos");

export function provideTodos(todos: Todos = createTodos()): Todos {
  provide(TODOS_KEY, todos);
  return todos;
}

export function useTodos(): Todos {
  const found = inject(TODOS_KEY, null);
  if (!found) throw new Error("useTodos(): 请先在上层调用 provideTodos()");
  return found;
}
