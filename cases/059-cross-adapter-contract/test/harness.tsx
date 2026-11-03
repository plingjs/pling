import { act, createElement, useSyncExternalStore, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, nextTick, onMounted, onUnmounted, ref } from "vue";
import {
  createExecutor,
  createPolicy,
  type ActionView,
  type ConfirmRequest,
  type ExecResult,
  type RecordView,
  type Registry,
  type Snapshot,
  type UnavailableView,
} from "@plingjs/core";
import {
  PlingProvider,
  createPling as createReactPling,
  usePlingRecord,
  usePlingTool,
} from "@plingjs/react";
import { createPling as createVuePling } from "@plingjs/vue";
import { createPling as createVanillaPling, type ToolOptions } from "@plingjs/vanilla";
import { TodoModel, type Todo } from "./model";

export const ADAPTERS = ["react", "vue", "vanilla"] as const;
export type AdapterName = (typeof ADAPTERS)[number];

export interface ExecuteOutcome {
  result: ExecResult;
  requests: ConfirmRequest[];
}

export interface AdapterHarness {
  readonly name: AdapterName;
  readonly host: HTMLElement;
  readonly registry: Registry;
  readonly model: TodoModel;
  snapshot(): Snapshot;
  execute(id: string, args?: Record<string, unknown>, decision?: boolean | "always"): Promise<ExecuteOutcome>;
  flush(): Promise<void>;
  destroy(): Promise<void>;
}

export function actionShape(action: ActionView) {
  return {
    id: action.id,
    primitive: action.primitive,
    description: action.description,
    kind: action.kind,
    approval: action.approval,
    params: action.params,
    fidelity: action.fidelity,
    source: action.source,
    scope: action.scope,
    scopePath: action.scopePath,
    handoff: action.handoff,
    flowSteps: action.flowSteps,
    offscreen: action.offscreen,
  };
}

function recordShape(record: RecordView) {
  return {
    id: record.id,
    label: record.label,
    fields: record.fields,
    scope: record.scope,
    source: record.source,
  };
}

function unavailableShape(action: UnavailableView) {
  return {
    id: action.id,
    description: action.description,
    reason: action.reason,
    scopePath: action.scopePath,
  };
}

const byId = (left: { id: string }, right: { id: string }): number => left.id.localeCompare(right.id);

/** 快照里有不少「顺序不影响契约」的数组；统一按 id 排序再比较。 */
export function projectSnapshot(snapshot: Snapshot) {
  return {
    actions: snapshot.actions.map(actionShape).sort(byId),
    records: snapshot.records.map(recordShape).sort(byId),
    recordsTotal: snapshot.recordsTotal,
    recordIds: [...snapshot.recordIds].sort(),
    recordIdsTotal: snapshot.recordIdsTotal,
    unavailable: snapshot.unavailable.map(unavailableShape).sort(byId),
    unavailableTotal: snapshot.unavailableTotal,
    total: snapshot.total,
    state: snapshot.state,
  };
}

const addOptions = {
  id: "add_todo",
  desc: "新增一条待办",
  kind: "write" as const,
  params: [{ name: "text", label: "待办内容" }],
};

const draftOptions = {
  id: "draft",
  desc: "填写新待办内容",
  kind: "write" as const,
  action: "fill" as const,
};

const clearOptions = {
  id: "clear_completed",
  desc: "清除已完成的待办",
  kind: "danger" as const,
};

const syncOptions = {
  id: "sync",
  desc: "从服务器同步待办",
  kind: "read" as const,
};

function ReactTodo({ model }: { model: TodoModel }) {
  const rows = useSyncExternalStore(model.subscribe, model.snapshot, model.snapshot);
  const [draft, setDraft] = useState("");
  const draftRef = usePlingTool<HTMLInputElement>(draftOptions);
  const addRef = usePlingTool<HTMLButtonElement>({
    ...addOptions,
    run: (args: Record<string, unknown>) => model.add(String(args.text ?? "")),
  });
  const syncRef = usePlingTool<HTMLButtonElement>(syncOptions);
  const clearRef = usePlingTool<HTMLButtonElement>({
    ...clearOptions,
    run: () => model.clearDone(),
  });

  return (
    <section>
      <input
        ref={draftRef}
        aria-label="新待办"
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
      />
      <button
        ref={addRef}
        onClick={() => {
          model.add(draft);
          setDraft("");
        }}
      >
        新增
      </button>
      <button ref={syncRef} disabled>同步</button>
      <button ref={clearRef} onClick={() => model.clearDone()}>清除已完成</button>
      <ul>
        {rows.map((todo) => <ReactRow key={todo.id} todo={todo} model={model} />)}
      </ul>
    </section>
  );
}

function ReactRow({ todo, model }: { todo: Todo; model: TodoModel }) {
  const record = usePlingRecord<HTMLLIElement>({ data: todo, label: `待办：${todo.text}` });
  return (
    <li ref={record}>
      <span>{todo.text}</span>
      <button onClick={() => model.toggle(todo.id)}>标记完成</button>
      <button onClick={() => model.remove(todo.id)}>删除</button>
    </li>
  );
}

async function mountReact(): Promise<AdapterHarness> {
  const model = new TodoModel();
  const host = document.createElement("div");
  document.body.append(host);
  const pling = createReactPling({ derive: { root: host }, presence: false, onWarn: () => {} });
  const root: Root = createRoot(host);

  await act(async () => {
    root.render(createElement(PlingProvider, { pling }, createElement(ReactTodo, { model })));
  });

  const flush = async (): Promise<void> => {
    await act(async () => {
      await Promise.resolve();
    });
    pling.derived()?.sync();
  };
  const run = async <T,>(fn: () => T | Promise<T>): Promise<T> => {
    let value!: T;
    await act(async () => {
      value = await fn();
    });
    return value;
  };
  await flush();

  return makeHarness({
    name: "react",
    host,
    model,
    registry: pling.registry,
    run,
    flush,
    async destroy() {
      await act(async () => root.unmount());
      pling.destroy();
      host.remove();
    },
  });
}

function mountVue(): AdapterHarness {
  const model = new TodoModel();
  const host = document.createElement("div");
  document.body.append(host);
  const pling = createVuePling({ derive: true, presence: false, onWarn: () => {} });

  const TodoView = defineComponent({
    setup() {
      const rows = ref<Todo[]>(model.snapshot().map((todo) => ({ ...todo })));
      const draft = ref("");
      let stop: (() => void) | null = null;

      const sync = (): void => {
        rows.value = model.snapshot().map((todo) => ({ ...todo }));
      };
      onMounted(() => {
        stop = model.subscribe(sync);
      });
      onUnmounted(() => stop?.());

      const add = (text: string): void => {
        model.add(text);
        draft.value = "";
      };
      const addTool = {
        ...addOptions,
        run: (args: Record<string, unknown>) => model.add(String(args.text ?? "")),
      };
      const syncTool = { ...syncOptions, run: () => undefined };
      const clearTool = { ...clearOptions, run: () => model.clearDone() };

      return {
        rows,
        draft,
        add,
        addTool,
        draftOptions,
        syncTool,
        clearTool,
        model,
      };
    },
    template: `
      <section>
        <input v-model="draft" aria-label="新待办" v-tool="draftOptions" />
        <button v-tool="addTool" @click="add(draft)">新增</button>
        <button v-tool="syncTool" disabled>同步</button>
        <button v-tool="clearTool" @click="model.clearDone()">清除已完成</button>
        <ul>
          <li
            v-for="todo in rows"
            :key="todo.id"
            v-record="{ data: todo, label: '待办：' + todo.text }"
          >
            <span>{{ todo.text }}</span>
            <button @click="model.toggle(todo.id)">标记完成</button>
            <button @click="model.remove(todo.id)">删除</button>
          </li>
        </ul>
      </section>
    `,
  });

  const wrapper: VueWrapper = mount(TodoView, {
    attachTo: host,
    global: { plugins: [pling.plugin] },
  });

  const flush = async (): Promise<void> => {
    await nextTick();
    await nextTick();
    pling.derived()?.sync();
  };
  const run = async <T,>(fn: () => T | Promise<T>): Promise<T> => {
    const value = await fn();
    await nextTick();
    return value;
  };

  return makeHarness({
    name: "vue",
    host,
    model,
    registry: pling.registry,
    run,
    flush,
    async destroy() {
      wrapper.unmount();
      pling.destroy();
      host.remove();
    },
  });
}

async function flushVanilla(pling: ReturnType<typeof createVanillaPling>): Promise<void> {
  await Promise.resolve();
  pling.derived()?.sync();
}

function mountVanilla(): AdapterHarness {
  const model = new TodoModel();
  const host = document.createElement("div");
  document.body.append(host);

  const section = document.createElement("section");
  const input = document.createElement("input");
  input.setAttribute("aria-label", "新待办");
  const add = document.createElement("button");
  add.textContent = "新增";
  const sync = document.createElement("button");
  sync.textContent = "同步";
  sync.disabled = true;
  const clear = document.createElement("button");
  clear.textContent = "清除已完成";
  const list = document.createElement("ul");
  section.append(input, add, sync, clear, list);
  host.append(section);

  const pling = createVanillaPling({
    derive: { root: host },
    presence: false,
    onWarn: () => {},
  });

  const tool = (element: Element, options: ToolOptions): void => {
    pling.tool(element, options);
  };
  tool(input, draftOptions);
  tool(add, { ...addOptions, run: (args) => model.add(String((args as Record<string, unknown>).text ?? "")) });
  tool(sync, { ...syncOptions, run: () => undefined });
  tool(clear, { ...clearOptions, run: () => model.clearDone() });

  add.addEventListener("click", () => {
    model.add(input.value);
    input.value = "";
  });
  clear.addEventListener("click", () => model.clearDone());

  const rowUnbinds: Array<() => void> = [];
  const renderRows = (): void => {
    for (const unbind of rowUnbinds.splice(0)) unbind();
    list.replaceChildren();
    for (const todo of model.snapshot()) {
      const row = document.createElement("li");
      const text = document.createElement("span");
      text.textContent = todo.text;
      const complete = document.createElement("button");
      complete.textContent = "标记完成";
      complete.addEventListener("click", () => model.toggle(todo.id));
      const remove = document.createElement("button");
      remove.textContent = "删除";
      remove.addEventListener("click", () => model.remove(todo.id));
      row.append(text, complete, remove);
      list.append(row);
      rowUnbinds.push(pling.record(row, { data: todo, label: `待办：${todo.text}` }));
    }
    pling.derived()?.sync();
  };
  const stop = model.subscribe(renderRows);
  renderRows();

  const flush = async (): Promise<void> => flushVanilla(pling);
  const run = <T,>(fn: () => T | Promise<T>): Promise<T> => Promise.resolve(fn());

  return makeHarness({
    name: "vanilla",
    host,
    model,
    registry: pling.registry,
    run,
    flush,
    async destroy() {
      stop();
      for (const unbind of rowUnbinds.splice(0)) unbind();
      pling.destroy();
      host.remove();
    },
  });
}

function makeHarness(options: {
  name: AdapterName;
  host: HTMLElement;
  model: TodoModel;
  registry: Registry;
  run<T>(fn: () => T | Promise<T>): Promise<T>;
  flush(): Promise<void>;
  destroy(): Promise<void>;
}): AdapterHarness {
  let destroyed = false;
  return {
    name: options.name,
    host: options.host,
    model: options.model,
    registry: options.registry,
    snapshot: () => options.registry.snapshot(),
    async execute(id, args = {}, decision = true) {
      const requests: ConfirmRequest[] = [];
      const policy = createPolicy(async (request) => {
        requests.push(request);
        return decision;
      });
      const result = await options.run(() =>
        createExecutor({ registry: options.registry, policy, evidence: false })
          .execute(id, JSON.stringify(args)));
      await options.flush();
      return { result, requests };
    },
    flush: options.flush,
    async destroy() {
      if (destroyed) return;
      destroyed = true;
      await options.destroy();
    },
  };
}

export async function mountAdapter(name: AdapterName): Promise<AdapterHarness> {
  if (name === "react") return mountReact();
  if (name === "vue") return mountVue();
  return mountVanilla();
}

export async function mountAll(): Promise<AdapterHarness[]> {
  return Promise.all(ADAPTERS.map(mountAdapter));
}

export async function destroyAll(items: readonly AdapterHarness[]): Promise<void> {
  for (const item of [...items].reverse()) {
    try {
      await item.destroy();
    } catch {
      // 清理失败不能掩盖真正的断言失败。
    }
  }
  document.body.replaceChildren();
}
