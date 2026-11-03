import { computed, inject, provide, ref, watch, type InjectionKey } from "vue";
import type { Filter, Priority, Todo } from "../types";

// 本地 state 的 Todo 应用（不依赖 Pinia / Vuex）。
//
// `createTodos()` 是个纯工厂：给它初始数据，它给你一坨响应式状态和动作。
// 好处是测试可以直接 `createTodos({ initial, persist: false })`，不用挂组件。
// 以后要换 Pinia，改的也只是这个文件 + 一处 provide —— 组件只认 `useTodos()`。

const STORAGE_KEY = "pling:case-040:todos";

/** 演示用的图形验证码：只给**人**看，不注册成动作、也不进页面状态。 */
export const EXPORT_CODE = "7K3P";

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
 * 覆盖一个「完整版 todo」该有的动作：新增 / 勾选 / 编辑 / 删除 / 改优先级 /
 * 全选 / 清除已完成 / 筛选 / 搜索 / 重置。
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

  // 导出（S5 人工接力的载体）：打开面板 → 人输入验证码 → 导出落库
  const exportOpen = ref(false);
  const captcha = ref("");
  const exportError = ref("");
  const exported = ref<Todo[] | null>(null);

  // 附件（S13）：选文件这件事 agent 做不了 —— 浏览器不允许脚本替人选文件。
  // 所以它是一条 handoff：模型发起、框架把目标圈出来、用户自己点开文件选择器。
  const attachment = ref<{ name: string; size: number } | null>(null);
  const attachmentError = ref("");

  function setAttachment(file: File | null): boolean {
    if (!file) return false;
    if (file.size > 10 * 1024 * 1024) {
      attachmentError.value = "文件超过 10MB，请换一个";
      return false;
    }
    attachmentError.value = "";
    attachment.value = { name: file.name, size: file.size };
    return true;
  }

  function clearAttachment(): void {
    attachment.value = null;
    attachmentError.value = "";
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

  function add(text: string = draft.value, priority: Priority = draftPriority.value): Todo | null {
    const value = text.trim();
    if (!value) return null;
    const todo: Todo = { id: nextId(), text: value, done: false, priority, createdAt: Date.now() };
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

  /** 全选 / 全部取消：一条没完成就全选，否则全取消 */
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

  function openExport(): void {
    exportOpen.value = true;
    captcha.value = "";
    exportError.value = "";
  }

  function closeExport(): void {
    exportOpen.value = false;
    captcha.value = "";
    exportError.value = "";
  }

  /** 只有人点这个按钮才会走到这里；agent 调用的是 handoff 声明，不会替人输验证码。 */
  function confirmExport(): boolean {
    if (captcha.value.trim().toUpperCase() !== EXPORT_CODE) {
      exportError.value = "验证码不正确，请重新输入";
      return false;
    }
    exported.value = items.value.map((todo) => ({ ...todo }));
    exportOpen.value = false;
    captcha.value = "";
    exportError.value = "";
    return true;
  }

  /** 回到初始状态（连同 localStorage 一起清掉） */
  function reset(): void {
    items.value = resetSource.map((todo) => ({ ...todo }));
    query.value = "";
    filter.value = "all";
    draft.value = "";
    draftPriority.value = "normal";
    cancelEdit();
    closeExport();
    exported.value = null;
    clearAttachment();
    seq = maxSeq(items.value);
    if (persist) write();
  }

  function write(): void {
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, JSON.stringify(items.value));
    } catch {
      // 存储配额 / 隐私模式：静默降级，不影响页面
    }
  }

  if (persist) {
    watch(items, write, { deep: true });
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
    exportOpen,
    captcha,
    exportError,
    exported,
    attachment,
    attachmentError,
    setAttachment,
    clearAttachment,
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
    openExport,
    closeExport,
    confirmExport,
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
