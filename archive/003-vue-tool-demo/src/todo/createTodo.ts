import { computed, reactive, ref } from "vue";
import type { Toolkit } from "../toolkit/registry";

export interface Todo {
  id: string;
  text: string;
  done: boolean;
}

export type Filter = "all" | "active" | "done";

export interface TodoApi {
  todos: Todo[];
  visible: Todo[];
  remaining: number;
  filter: Filter;
  addTodo: (text: string) => void;
  toggleTodo: (id: string) => void;
  removeTodo: (id: string) => void;
  setFilter: (value: Filter) => void;
  clearCompleted: () => void;
}

/**
 * 普通的 Vue todo 业务逻辑。
 * 唯一的"改造"：用 `toolkit.tool(meta, fn)` 包一下要暴露的操作——
 * 使用方式和普通函数完全一样（`@click="addTodo(text)"`）。
 */
export function createTodo(toolkit: Toolkit): TodoApi {
  const todos = reactive<Todo[]>([]);
  const filter = ref<Filter>("all");
  let seq = 0;

  const visible = computed(() =>
    todos.filter((t) =>
      filter.value === "all" ? true : filter.value === "active" ? !t.done : t.done,
    ),
  );
  const remaining = computed(() => todos.filter((t) => !t.done).length);
  const todoIds = (): string[] => todos.map((t) => t.id);

  const addTodo = toolkit.tool(
    { id: "add_todo", description: "新增一条待办", params: [{ name: "text", label: "内容" }] },
    (text: string) => {
      const value = String(text ?? "").trim();
      if (value) todos.push({ id: `t${++seq}`, text: value, done: false });
    },
  );

  const toggleTodo = toolkit.tool(
    {
      id: "toggle_todo",
      description: "切换某条待办的完成状态",
      params: [{ name: "id", label: "待办", type: "select", options: todoIds }],
    },
    (id: string) => {
      const target = todos.find((t) => t.id === id);
      if (target) target.done = !target.done;
    },
  );

  const removeTodo = toolkit.tool(
    {
      id: "remove_todo",
      description: "删除某条待办",
      params: [{ name: "id", label: "待办", type: "select", options: todoIds }],
    },
    (id: string) => {
      const index = todos.findIndex((t) => t.id === id);
      if (index >= 0) todos.splice(index, 1);
    },
  );

  const setFilter = toolkit.tool(
    {
      id: "set_filter",
      description: "切换筛选条件",
      params: [{ name: "value", label: "筛选", type: "select", options: ["all", "active", "done"] }],
    },
    (value: Filter) => {
      filter.value = value;
    },
  );

  const clearCompleted = toolkit.tool({ id: "clear_completed", description: "清除所有已完成" }, () => {
    for (let i = todos.length - 1; i >= 0; i -= 1) {
      if (todos[i]?.done) todos.splice(i, 1);
    }
  });

  return reactive({
    todos,
    visible,
    remaining,
    filter,
    addTodo,
    toggleTodo,
    removeTodo,
    setFilter,
    clearCompleted,
  }) as TodoApi;
}
