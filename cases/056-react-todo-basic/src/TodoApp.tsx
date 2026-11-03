import { useEffect, useMemo, useRef, useState } from "react";
import { createExecutor, createPolicy, type ExecResult } from "@plingjs/core";
import { usePling, usePlingRecord, usePlingScope, usePlingState, usePlingTool, type PlingElement } from "@plingjs/react";

interface Todo {
  id: string;
  text: string;
  done: boolean;
}

const INITIAL: Todo[] = [
  { id: "t1", text: "读完《设计数据密集型应用》第 3 章", done: false },
  { id: "t2", text: "给猫买猫粮", done: true },
  { id: "t3", text: "预约牙医", done: false },
  { id: "t4", text: "整理本周会议纪要", done: false },
  { id: "t5", text: "给绿植浇水", done: true },
];

export function TodoApp() {
  const pling = usePling();
  const [todos, setTodos] = useState<Todo[]>(INITIAL);
  const [draft, setDraft] = useState("");
  const seq = useRef(6);

  const addTodo = () => {
    const text = draft.trim();
    if (!text) return;
    const id = `t${seq.current++}`;
    setTodos((items) => [...items, { id, text, done: false }]);
    setDraft("");
  };

  const toggleTodo = (id: string) => {
    setTodos((items) => items.map((item) => (item.id === id ? { ...item, done: !item.done } : item)));
  };

  const removeTodo = (id: string) => setTodos((items) => items.filter((item) => item.id !== id));
  const clearCompleted = () => setTodos((items) => items.filter((item) => !item.done));
  const remaining = todos.filter((item) => !item.done).length;

  // 只读状态视图：模型不必靠猜就能看到「现在有几条、分别是哪几条」。
  // 写入仍然只能走下面声明的动作，因此权限与确认闸门不会被绕过。
  usePlingState("todo", () => ({
    total: todos.length,
    remaining,
    items: todos.map(({ id, text, done }) => ({ id, text, done })),
  }), { description: "待办列表：总数、未完成数与每一条的内容 / 完成状态" });

  const composerRef = usePlingTool<HTMLInputElement>({
    id: "composer_text",
    desc: "填写要新增的待办内容",
    action: "fill",
    params: [{ name: "text", label: "待办内容" }],
    available: () => true,
  });
  const submitRef = usePlingTool<HTMLButtonElement>({
    id: "composer_submit",
    desc: "把输入框里的内容加进待办列表",
    available: () => (draft.trim() ? true : "输入框是空的，先填写待办内容"),
  });
  const clearRef = usePlingTool<HTMLButtonElement>({
    id: "clear_completed",
    desc: "删除所有已完成的待办",
    kind: "danger",
    available: () => (todos.some((item) => item.done) ? true : "当前没有已完成的待办"),
  });
  const composerScope = usePlingScope<HTMLDivElement>({
    id: "composer",
    label: "新增待办",
    description: "填写内容并提交",
    role: "toolbar",
  });
  const listScope = usePlingScope<HTMLUListElement>({
    id: "todos",
    label: "待办列表",
    description: "每一行是一条待办，包含内容与完成状态",
    role: "list",
  });
  const footerScope = usePlingScope<HTMLElement>({
    id: "summary",
    label: "统计与批量操作",
    role: "toolbar",
  });

  return (
    <main className="shell">
      <section className="todo-panel" aria-label="Todo 业务页面">
        <header className="hero">
          <div>
            <p className="eyebrow">REACT · TODO</p>
            <h1>今天要做什么？</h1>
            <p className="lede">业务仍然是普通 React + 本地 state。只给元素加一个 hook，动作就能被 agent 精确调用。</p>
          </div>
          <div className="count" aria-label={`${remaining} 条未完成`}>
            <strong>{remaining}</strong>
            <span>未完成</span>
          </div>
        </header>

        <div className="composer" ref={composerScope}>
          <input
            ref={composerRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") addTodo();
            }}
            placeholder="写下一件要做的事…"
            aria-label="新待办内容"
          />
          <button ref={submitRef} onClick={addTodo} disabled={!draft.trim()}>新增</button>
        </div>

        <ul className="todo-list" ref={listScope}>
          {todos.map((todo) => (
            <TodoRow key={todo.id} todo={todo} onToggle={toggleTodo} onRemove={removeTodo} />
          ))}
          {todos.length === 0 && <li className="empty">列表空了。写一件小事开始吧。</li>}
        </ul>

        <footer className="todo-footer" ref={footerScope}>
          <span>{todos.length} 条待办</span>
          <button ref={clearRef} onClick={clearCompleted} disabled={!todos.some((item) => item.done)}>
            清除已完成
          </button>
        </footer>
      </section>

      <ActionConsole pling={pling} />
    </main>
  );
}

function TodoRow({ todo, onToggle, onRemove }: {
  todo: Todo;
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const record = usePlingRecord({ data: todo, label: `待办：${todo.text}` });
  const toggleRef = usePlingTool<HTMLButtonElement>({
    id: `toggle@${todo.id}`,
    desc: `${todo.done ? "取消完成" : "标记完成"}：${todo.text}`,
  });
  const removeRef = usePlingTool<HTMLButtonElement>({
    id: `remove@${todo.id}`,
    desc: `删除待办：${todo.text}（不可逆）`,
    kind: "danger",
  });

  return (
    <li className={todo.done ? "todo done" : "todo"} ref={record}>
      <button ref={toggleRef} className="check" onClick={() => onToggle(todo.id)} aria-label={todo.done ? "取消完成" : "标记完成"}>
        {todo.done ? "✓" : ""}
      </button>
      <span className="text">{todo.text}</span>
      <button ref={removeRef} className="remove" onClick={() => onRemove(todo.id)} aria-label="删除">×</button>
    </li>
  );
}

interface ActionRow {
  id: string;
  description: string;
  params: unknown;
}

function ActionConsole({ pling }: { pling: PlingElement }) {
  const active = pling;
  const snapshot = () => active.registry.snapshot();
  const [actions, setActions] = useState<ActionRow[]>(() => snapshot().actions);
  const [state, setState] = useState<Record<string, unknown>>(() => snapshot().state);
  const [args, setArgs] = useState<Record<string, string>>({});
  const [result, setResult] = useState<string>("还没有执行动作。");
  const executor = useMemo(
    () => createExecutor({ registry: active.registry, policy: createPolicy(async () => true) }),
    [active],
  );

  useEffect(() => active.registry.onChange(() => {
    setActions(snapshot().actions);
    setState(snapshot().state);
  }), [active]);

  const run = async (action: ActionRow) => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(args[action.id] || "{}") as Record<string, unknown>;
    } catch {
      setResult("参数不是合法 JSON");
      return;
    }
    const out: ExecResult = await executor.execute(action.id, JSON.stringify(parsed));
    setResult(JSON.stringify(out, null, 2));
  };

  return (
    <aside className="console" aria-label="动作测试台">
      <div className="console-head">
        <div>
          <p className="eyebrow">PLING SURFACE</p>
          <h2>已注册动作</h2>
        </div>
        <span className="badge">{actions.length}</span>
      </div>
      <p className="hint">这里的每一行都是模型会看到的动作。点「执行」等价于人手操作左侧页面。</p>
      <details className="state-view">
        <summary>只读状态视图</summary>
        <pre>{JSON.stringify(state, null, 2) || "{}"}</pre>
      </details>
      <div className="action-list">
        {actions.map((action) => (
          <div className="action" key={action.id}>
            <div className="action-title">
              <code>{action.id}</code>
              <button onClick={() => void run(action)}>执行</button>
            </div>
            <p>{action.description}</p>
            {hasParams(action.params) && (
              <input
                value={args[action.id] ?? ""}
                onChange={(event) => setArgs((current) => ({ ...current, [action.id]: event.target.value }))}
                placeholder='参数 JSON，例如 {"text":"写周报"}'
              />
            )}
          </div>
        ))}
      </div>
      <pre className="result">{result}</pre>
    </aside>
  );
}

function hasParams(params: unknown): boolean {
  if (!params || typeof params !== "object") return false;
  const properties = (params as { properties?: unknown }).properties;
  return Boolean(properties && Object.keys(properties).length > 0);
}
