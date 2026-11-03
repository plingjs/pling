import type { Ref } from "vue";
import type { Filter, Priority, Todo } from "./types";

/** 同一套 Todo 业务规则：Pinia / Vuex 只负责把状态装起来。 */
export interface TodoCounts {
  total: number;
  active: number;
  completed: number;
}

export type ReadRef<T> = Readonly<Ref<T>>;

export interface Todos {
  items: ReadRef<Todo[]>;
  query: Ref<string>;
  filter: ReadRef<Filter>;
  draft: Ref<string>;
  draftPriority: Ref<Priority>;
  editingId: ReadRef<string | null>;
  editingText: Ref<string>;
  visible: ReadRef<Todo[]>;
  counts: ReadRef<TodoCounts>;
  allDone: ReadRef<boolean>;
  isFiltered: ReadRef<boolean>;
  add(text?: string, priority?: Priority): Todo | null;
  remove(id: string): boolean;
  toggle(id: string, done?: boolean): void;
  setPriority(id: string, priority: Priority): void;
  updateText(id: string, text: string): boolean;
  toggleAll(done?: boolean): void;
  clearCompleted(): number;
  startEdit(id: string): void;
  commitEdit(): boolean;
  cancelEdit(): void;
  setFilter(value: Filter): void;
  setQuery(value: string): void;
  reset(): void;
}

const SEED: Omit<Todo, "createdAt">[] = [
  { id: "t1", text: "读完《设计数据密集型应用》第 3 章", done: false, priority: "high" },
  { id: "t2", text: "把周报发给团队", done: true, priority: "normal" },
  { id: "t3", text: "评审支付接口设计", done: false, priority: "high" },
  { id: "t4", text: "给猫买猫粮", done: false, priority: "low" },
  { id: "t5", text: "预约牙医", done: false, priority: "normal" },
  { id: "t6", text: "退掉上个月多买的显示器支架", done: true, priority: "low" },
];

export function seedTodos(): Todo[] {
  return SEED.map((todo, index) => ({ ...todo, createdAt: index }));
}

export function visibleTodos(items: readonly Todo[], query: string, filter: Filter): Todo[] {
  const keyword = query.trim().toLowerCase();
  return items.filter((todo) => {
    if (filter === "active" && todo.done) return false;
    if (filter === "completed" && !todo.done) return false;
    if (keyword && !todo.text.toLowerCase().includes(keyword)) return false;
    return true;
  });
}

export function countTodos(items: readonly Todo[]): TodoCounts {
  let completed = 0;
  for (const todo of items) if (todo.done) completed += 1;
  return { total: items.length, completed, active: items.length - completed };
}

export function nextTodo(items: readonly Todo[], text: string, priority: Priority): Todo {
  const seq = items.reduce((max, todo) => Math.max(max, Number(todo.id.replace(/\D/g, "")) || 0), 0);
  return { id: `t${seq + 1}`, text: text.trim(), done: false, priority, createdAt: Date.now() };
}
