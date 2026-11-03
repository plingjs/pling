import Vue, { onBeforeUnmount, onMounted, ref, computed, type CreateElement } from "vue";
import { createExecutor, createPolicy, type Executor } from "@plingjs/core";
import {
  createPling,
  useAgentState,
  type AgentSetup,
  type VanillaDock,
  type Vue2Pling,
} from "@plingjs/vue2";

interface Todo {
  id: string;
  text: string;
  done: boolean;
}

export interface TodoAppOptions {
  presence?: boolean;
  onWarn?: (message: string) => void;
  agent?: AgentSetup;
  dock?: boolean;
}

export interface TodoApp {
  pling: Vue2Pling;
  executor: Executor;
  dock: VanillaDock | null;
  vm: Vue;
  destroy(): void;
}

const INITIAL: Todo[] = [
  { id: "t1", text: "读完《设计数据密集型应用》第 3 章", done: false },
  { id: "t2", text: "给猫买猫粮", done: true },
  { id: "t3", text: "预约牙医", done: false },
  { id: "t4", text: "整理本周会议纪要", done: false },
  { id: "t5", text: "给绿植浇水", done: true },
];

/**
 * Vue 2.7 的业务页面仍然是普通 Vue：数据在组件里，更新方式不变。
 * Pling 只把已有元素和只读视图接到同一份页面能力注册表。
 */
export function createTodoApp(root: HTMLElement, options: TodoAppOptions = {}): TodoApp {
  const pling = createPling({
    presence: options.presence ?? true,
    onWarn: options.onWarn ?? ((message) => console.warn(message)),
    agent: options.agent ?? { config: { limits: { maxTurns: 100 } } },
  });
  Vue.use(pling.plugin);

  let dock: VanillaDock | null = null;
  let offState: (() => void) | null = null;

  const mountNode = document.createElement("div");
  root.replaceChildren(mountNode);

  const vm = new Vue({
    setup() {
      const todos = ref<Todo[]>(INITIAL.map((todo) => ({ ...todo })));
      const draft = ref("");
      const seq = ref(INITIAL.length + 1);
      const remaining = computed(() => todos.value.filter((todo) => !todo.done).length);

      useAgentState("todo", () => ({
        total: todos.value.length,
        remaining: remaining.value,
        items: todos.value.map(({ id, text, done }) => ({ id, text, done })),
      }), { description: "待办列表：总数、未完成数与每一条的内容 / 完成状态" });

      function addTodo(): void {
        const text = draft.value.trim();
        if (!text) return;
        todos.value.push({ id: `t${seq.value++}`, text, done: false });
        draft.value = "";
      }

      function toggleTodo(id: string): void {
        const todo = todos.value.find((item) => item.id === id);
        if (todo) todo.done = !todo.done;
      }

      function removeTodo(id: string): void {
        todos.value = todos.value.filter((todo) => todo.id !== id);
      }

      function clearCompleted(): void {
        todos.value = todos.value.filter((todo) => !todo.done);
      }

      onMounted(() => {
        if (options.dock === false) return;
        dock = pling.dock({
          title: "Todo 助手",
          quick: ["新增一条「写周报」", "把第一条待办标记完成", "删除「给猫买猫粮」"],
        });
      });

      onBeforeUnmount(() => {
        offState?.();
        offState = null;
        dock?.destroy();
        dock = null;
      });

      return { todos, draft, remaining, addTodo, toggleTodo, removeTodo, clearCompleted };
    },
    render(this: any, h: CreateElement) {
      const todoTool = (id: string, desc: string, kind?: "write" | "danger") => ({
        name: "tool",
        value: { id, desc, ...(kind ? { kind } : {}) },
      });

      return h("main", { class: "shell" }, [
        h("section", {
          class: "todo-panel",
          attrs: { "aria-label": "Todo 业务页面" },
        }, [
          h("header", { class: "hero" }, [
            h("div", [
              h("p", { class: "eyebrow" }, "VUE 2.7 · TODO"),
              h("h1", "今天要做什么？"),
              h("p", { class: "lede" }, "业务代码不变；指令只负责把已有页面事实交给 Agent。"),
            ]),
            h("div", {
              class: "count",
              attrs: { "aria-label": `${this.remaining} 条未完成` },
            }, [h("strong", String(this.remaining)), h("span", "未完成")]),
          ]),
          h("div", {
            class: "composer",
            directives: [{ name: "scope", value: { id: "composer", label: "新增待办", role: "toolbar" } }],
          }, [
            h("input", {
              attrs: { placeholder: "写下一件要做的事…", "aria-label": "新待办内容" },
              domProps: { value: this.draft },
              directives: [{
                name: "tool",
                value: {
                  id: "composer_text",
                  desc: "填写要新增的待办内容",
                  action: "fill",
                  params: [{ name: "text", label: "待办内容" }],
                },
              }],
              on: { input: (event: Event) => { this.draft = (event.target as HTMLInputElement).value; } },
            }),
            h("button", {
              attrs: { type: "button" },
              domProps: { disabled: !this.draft.trim() },
              directives: [{
                name: "tool",
                value: {
                  id: "composer_submit",
                  desc: "把输入框里的内容加进待办列表",
                  available: () => {
                    const input = document.querySelector<HTMLInputElement>(".composer input");
                    return input?.value.trim() ? true : "输入框是空的，先填写待办内容";
                  },
                },
              }],
              on: { click: this.addTodo },
            }, "新增"),
          ]),
          h("ul", {
            class: "todo-list",
            directives: [{
              name: "scope",
              value: { id: "todos", label: "待办列表", description: "每一行是一条待办，包含内容与完成状态", role: "list" },
            }],
          }, this.todos.map((todo: Todo) => h("li", {
            key: todo.id,
            class: ["todo", { done: todo.done }],
            directives: [{
              name: "record",
              value: { data: todo, label: `待办：${todo.text}` },
            }],
          }, [
            h("button", {
              class: "check",
              attrs: { type: "button", "aria-label": todo.done ? "取消完成" : "标记完成" },
              directives: [todoTool(`toggle@${todo.id}`, `切换完成状态：${todo.text}`)],
              on: { click: () => this.toggleTodo(todo.id) },
            }, todo.done ? "✓" : ""),
            h("span", { class: "text" }, todo.text),
            h("button", {
              class: "remove",
              attrs: { type: "button", "aria-label": "删除" },
              directives: [todoTool(`remove@${todo.id}`, `删除待办：${todo.text}（不可逆）`, "danger")],
              on: { click: () => this.removeTodo(todo.id) },
            }, "×"),
          ]))),
          h("footer", {
            class: "todo-footer",
            directives: [{ name: "scope", value: { id: "summary", label: "统计与批量操作", role: "toolbar" } }],
          }, [
            h("span", `${this.todos.length} 条待办`),
            h("button", {
              attrs: { type: "button" },
              domProps: { disabled: !this.todos.some((todo: Todo) => todo.done) },
              directives: [{
                name: "tool",
                value: {
                  id: "clear_completed",
                  desc: "删除所有已完成的待办",
                  kind: "danger",
                  available: () => (this.todos.some((todo: Todo) => todo.done) ? true : "当前没有已完成的待办"),
                },
              }],
              on: { click: this.clearCompleted },
            }, "清除已完成"),
          ]),
        ]),
      ]);
    },
  }).$mount(mountNode);
  const executor = createExecutor({
    registry: pling.registry,
    policy: createPolicy(async () => true),
  });

  return {
    pling,
    executor,
    vm,
    get dock() { return dock; },
    destroy() {
      offState?.();
      offState = null;
      dock?.destroy();
      dock = null;
      vm.$destroy();
      pling.destroy();
      root.replaceChildren();
    },
  };
}
