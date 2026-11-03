import {
  createExecutor,
  createPolicy,
  type ActionView,
  type ExecResult,
  type Executor,
} from "@plingjs/core";
import {
  createPling,
  type AgentSetup,
  type VanillaDock,
  type VanillaPling,
} from "@plingjs/vanilla";
import { createHttpContinuityAuthority } from "@plingjs/continuity-http";

interface Todo {
  id: string;
  text: string;
  done: boolean;
}

interface RowView {
  todo: Todo;
  element: HTMLLIElement;
  check: HTMLButtonElement;
  dispose(): void;
}

export interface TodoAppOptions {
  /** 打开 L1 派生，验证显式声明与测试台排除规则。 */
  derive?: boolean;
  /** 默认开启动作存在感；测试可关闭。 */
  presence?: boolean;
  onWarn?: (message: string) => void;
  /** 测试 / 自定义模型接线；演示入口默认使用 `.env.local` + 100 轮。 */
  agent?: AgentSetup;
}

export interface TodoApp {
  pling: VanillaPling;
  executor: Executor;
  dock: VanillaDock;
  destroy(): void;
}

const INITIAL: Todo[] = [
  { id: "t1", text: "读完《设计数据密集型应用》第 3 章", done: false },
  { id: "t2", text: "给猫买猫粮", done: true },
  { id: "t3", text: "预约牙医", done: false },
  { id: "t4", text: "整理本周会议纪要", done: false },
  { id: "t5", text: "给绿植浇水", done: true },
];

const SHELL = `
  <main class="shell">
    <section class="todo-panel" aria-label="Todo 业务页面">
      <header class="hero">
        <div>
          <p class="eyebrow">CROSS-DEVICE CONTINUITY</p>
          <h1>今天要做什么？</h1>
          <p class="lede">
            在 A 设备发起一次任务，再打开 B 设备 / 浏览器：B 可以只读跟随 A，也可以显式接管。
            检查点与租约由同一个服务端裁决，不再依赖同一浏览器的 localStorage。
          </p>
        </div>
        <div class="count" data-count-box aria-label="3 条未完成">
          <strong data-count>3</strong>
          <span>未完成</span>
        </div>
      </header>

      <p class="continuity-hint" data-pling-ignore>
        验证方式：两个浏览器（或隐私窗口）都打开本页 → A 发起任务 → B「任务」里刷新并跟随 → B 接管后 A 会立即停止。
      </p>

      <div class="composer" data-composer>
        <input data-composer-input placeholder="写下一件要做的事…" aria-label="新待办内容" />
        <button data-composer-submit type="button" disabled>新增</button>
      </div>

      <ul class="todo-list" data-list></ul>

      <footer class="todo-footer" data-summary>
        <span data-total>5 条待办</span>
        <button data-clear type="button" disabled>清除已完成</button>
      </footer>
    </section>

    <aside class="console" data-pling-ignore aria-label="动作测试台">
      <div class="console-head">
        <div>
          <p class="eyebrow">PLING SURFACE</p>
          <h2>已注册动作</h2>
        </div>
        <span class="badge" data-action-count>0</span>
      </div>
      <p class="hint">
        这里的每一行都是模型会看到的动作。点「执行」等价于人手操作左侧页面；
        未列出的动作 = 此刻不可用（disabled、被裁剪或缺少前置条件）。
      </p>
      <details class="state-view">
        <summary>只读状态视图</summary>
        <pre data-state>{}</pre>
      </details>
      <div class="action-list" data-actions></div>
      <pre class="result" data-result>还没有执行动作。</pre>
    </aside>
  </main>
`;

function must<T extends Element>(root: ParentNode, selector: string): T {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`069 页面缺少元素：${selector}`);
  return node;
}

/**
 * 一个刻意「很普通」的原生 JS Todo。
 *
 * 绑定方式全部是显式调用，不依赖任何编译器 / 框架指令：
 *   · 输入框 -> pling.tool({ action: "fill" })
 *   · 按钮   -> pling.tool()，点击仍走元素原本的 click 监听
 *   · 每一行 -> pling.record()，字段从同一个对象实时读取
 *   · 三块区域 -> pling.scope()，子元素自动继承
 *   · 当前列表 -> pling.state()，只读视图
 */
export function createTodoApp(root: HTMLElement, options: TodoAppOptions = {}): TodoApp {
  root.innerHTML = SHELL;

  const pling = createPling({
    ui: { locale: "zh-CN" },
    derive: options.derive ?? false,
    presence: options.presence ?? true,
    onWarn: options.onWarn ?? ((message) => console.warn(message)),
    agent: options.agent ?? {
      config: { limits: { maxTurns: 100 } },
      continuity: {
        scope: "remote",
        authority: createHttpContinuityAuthority({ baseUrl: "/pling/continuity" }),
        leaseTtlMs: 30_000,
        takeover: "manual",
      },
    },
  });
  const executor = createExecutor({
    registry: pling.registry,
    policy: createPolicy(async () => true),
  });
  const dock = pling.dock({
    title: "Todo 助手",
    quick: ["新增一条「写周报」", "把「预约牙医」标记完成", "删除「给猫买猫粮」"],
  });

  const todos = INITIAL.map((todo) => ({ ...todo }));
  const rows = new Map<string, RowView>();
  let seq = INITIAL.length + 1;
  let draft = "";
  let destroyed = false;

  const countBox = must<HTMLElement>(root, "[data-count-box]");
  const count = must<HTMLElement>(root, "[data-count]");
  const composer = must<HTMLDivElement>(root, "[data-composer]");
  const input = must<HTMLInputElement>(root, "[data-composer-input]");
  const submit = must<HTMLButtonElement>(root, "[data-composer-submit]");
  const list = must<HTMLUListElement>(root, "[data-list]");
  const summary = must<HTMLElement>(root, "[data-summary]");
  const total = must<HTMLElement>(root, "[data-total]");
  const clear = must<HTMLButtonElement>(root, "[data-clear]");
  const actionCount = must<HTMLElement>(root, "[data-action-count]");
  const stateView = must<HTMLElement>(root, "[data-state]");
  const actionList = must<HTMLElement>(root, "[data-actions]");
  const resultView = must<HTMLElement>(root, "[data-result]");

  const empty = document.createElement("li");
  empty.className = "empty";
  empty.textContent = "列表空了。写一件小事开始吧。";

  const unbinds: Array<() => void> = [];
  const remember = (unbind: () => void): void => {
    unbinds.push(unbind);
  };

  const hasDone = (): boolean => todos.some((todo) => todo.done);

  function syncSummary(): void {
    const remaining = todos.filter((todo) => !todo.done).length;
    count.textContent = String(remaining);
    countBox.setAttribute("aria-label", `${remaining} 条未完成`);
    total.textContent = `${todos.length} 条待办`;
    clear.disabled = !hasDone();
  }

  function syncComposer(): void {
    submit.disabled = draft.trim().length === 0;
  }

  function syncEmpty(): void {
    if (todos.length === 0) {
      if (!empty.isConnected) list.append(empty);
    } else {
      empty.remove();
    }
  }

  function syncRow(row: RowView): void {
    row.element.classList.toggle("done", row.todo.done);
    row.check.textContent = row.todo.done ? "✓" : "";
    row.check.setAttribute("aria-label", row.todo.done ? "取消完成" : "标记完成");
  }

  function mountRow(todo: Todo): RowView {
    const element = document.createElement("li");
    element.className = "todo";

    const check = document.createElement("button");
    check.type = "button";
    check.className = "check";

    const text = document.createElement("span");
    text.className = "text";
    text.textContent = todo.text;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove";
    remove.setAttribute("aria-label", "删除");
    remove.textContent = "×";

    element.append(check, text, remove);
    list.append(element);

    // 元素已经在 DOM 里，nearestScope 才能从最近的 data-pling-scope 继承区域。
    const unbindRecord = pling.record(element, { data: todo, label: `待办：${todo.text}` });
    const unbindToggle = pling.tool(check, {
      id: `toggle@${todo.id}`,
      desc: `切换完成状态：${todo.text}`,
    });
    const unbindRemove = pling.tool(remove, {
      id: `remove@${todo.id}`,
      desc: `删除待办：${todo.text}（不可逆）`,
      kind: "danger",
    });

    const toggle = (): void => {
      todo.done = !todo.done;
      syncRow(row);
      syncSummary();
      refreshConsole();
    };
    const row: RowView = {
      todo,
      element,
      check,
      dispose() {
        if (!rows.has(todo.id)) return;
        rows.delete(todo.id);
        const index = todos.indexOf(todo);
        if (index >= 0) todos.splice(index, 1);
        // 先移出 DOM：派生器随后重扫时不会把正在注销的按钮重新派生出来。
        element.remove();
        check.removeEventListener("click", toggle);
        remove.removeEventListener("click", destroyRow);
        unbindToggle();
        unbindRemove();
        unbindRecord();
        syncSummary();
        syncEmpty();
        refreshConsole();
      },
    };

    const destroyRow = (): void => {
      if (!rows.has(todo.id)) return;
      row.dispose();
    };

    check.addEventListener("click", toggle);
    remove.addEventListener("click", destroyRow);

    rows.set(todo.id, row);
    syncRow(row);
    return row;
  }

  function addTodo(): void {
    const text = draft.trim();
    if (!text) return;
    const todo: Todo = { id: `t${seq++}`, text, done: false };
    todos.push(todo);
    draft = "";
    input.value = "";
    if (empty.isConnected) empty.remove();
    mountRow(todo);
    syncComposer();
    syncSummary();
    syncEmpty();
    refreshConsole();
  }

  function clearCompleted(): void {
    for (const row of [...rows.values()]) {
      if (row.todo.done) row.dispose();
    }
    for (let index = todos.length - 1; index >= 0; index -= 1) {
      if (todos[index]?.done) todos.splice(index, 1);
    }
    syncSummary();
    syncEmpty();
    refreshConsole();
  }

  function hasParams(action: ActionView): boolean {
    const properties = action.params?.properties;
    return Boolean(properties && Object.keys(properties).length > 0);
  }

  const args = new Map<string, string>();
  let busy = false;

  async function runAction(action: ActionView): Promise<void> {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(args.get(action.id) || "{}") as Record<string, unknown>;
    } catch {
      resultView.textContent = "参数不是合法 JSON";
      return;
    }

    busy = true;
    const output: ExecResult = await executor.execute(action.id, JSON.stringify(parsed));
    resultView.textContent = JSON.stringify(output, null, 2);
    busy = false;
    refreshConsole();
  }

  function renderAction(action: ActionView): HTMLElement {
    const card = document.createElement("div");
    card.className = "action";

    const title = document.createElement("div");
    title.className = "action-title";
    const code = document.createElement("code");
    code.textContent = action.id;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "执行";
    button.addEventListener("click", () => {
      if (!busy) void runAction(action);
    });
    title.append(code, button);

    const description = document.createElement("p");
    description.textContent = action.description;
    card.append(title, description);

    if (hasParams(action)) {
      const field = document.createElement("input");
      field.value = args.get(action.id) ?? "";
      field.placeholder = '参数 JSON，例如 {"text":"写周报"}';
      field.addEventListener("input", () => args.set(action.id, field.value));
      card.append(field);
    }
    return card;
  }

  function refreshConsole(): void {
    if (destroyed) return;
    const snapshot = pling.registry.snapshot();
    actionCount.textContent = String(snapshot.actions.length);
    stateView.textContent = JSON.stringify(snapshot.state, null, 2) || "{}";
    actionList.replaceChildren(...snapshot.actions.map(renderAction));
  }

  // ---- 固定声明：顺序无关；scope 先声明，后面的行才能继承 ----
  remember(pling.scope(composer, {
    id: "composer",
    label: "新增待办",
    description: "填写内容并提交",
    role: "toolbar",
  }));
  remember(pling.scope(list, {
    id: "todos",
    label: "待办列表",
    description: "每一行是一条待办，包含内容与完成状态",
    role: "list",
  }));
  remember(pling.scope(summary, {
    id: "summary",
    label: "统计与批量操作",
    role: "toolbar",
  }));

  remember(pling.tool(input, {
    id: "composer_text",
    desc: "填写要新增的待办内容",
    action: "fill",
    params: [{ name: "text", label: "待办内容" }],
  }));
  remember(pling.tool(submit, {
    id: "composer_submit",
    desc: "把输入框里的内容加进待办列表",
    available: () => (draft.trim() ? true : "输入框是空的，先填写待办内容"),
  }));
  remember(pling.tool(clear, {
    id: "clear_completed",
    desc: "删除所有已完成的待办",
    kind: "danger",
    available: () => (hasDone() ? true : "当前没有已完成的待办"),
  }));

  remember(pling.state("todo", () => ({
    total: todos.length,
    remaining: todos.filter((todo) => !todo.done).length,
    items: todos.map(({ id, text, done }) => ({ id, text, done })),
  }), { description: "待办列表：总数、未完成数与每一条的内容 / 完成状态" }));

  input.addEventListener("input", () => {
    const wasDisabled = submit.disabled;
    draft = input.value;
    syncComposer();
    // 打字只可能改变 composer_submit 的可用性；没必要每个键都重算整份快照。
    if (wasDisabled !== submit.disabled) refreshConsole();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") addTodo();
  });
  submit.addEventListener("click", addTodo);
  clear.addEventListener("click", clearCompleted);

  for (const todo of todos) mountRow(todo);
  syncComposer();
  syncSummary();
  syncEmpty();

  const offChange = pling.registry.onChange(() => {
    if (!busy) refreshConsole();
  });
  refreshConsole();

  return {
    pling,
    executor,
    dock,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      offChange();
      for (const row of [...rows.values()]) row.dispose();
      rows.clear();
      for (const unbind of unbinds.reverse()) unbind();
      unbinds.length = 0;
      dock.destroy();
      pling.destroy();
      root.replaceChildren();
    },
  };
}
