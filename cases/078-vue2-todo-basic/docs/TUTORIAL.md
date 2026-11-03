# Add Pling to a Vue 2.7 Todo app

## 1. Introduction

This case is the smallest complete Vue 2 integration in the repository. It
answers three questions with one running page:

- whether the Vue 2 adapter is an independent execution path;
- how Vue 2 directives connect an existing component to the shared page
  registry;
- what remains available when the business page uses Vue 2.7 instead of Vue 3.

The page itself is deliberately ordinary. Todos live in a component, rendering
uses Vue's `h()` function, and clicks still call component methods. Pling adds a
description of what the page can do and what it currently contains; it does not
take over the component's state or rendering.

The adapter requires Vue 2.7. The composition API is used by `useAgentState`;
Vue 2.6 and earlier are outside the supported range.

## 2. Quick start

Install the package in a Vue 2.7 application:

```bash
pnpm add @plingjs/vue2
```

Create one Pling instance and install its Vue plugin:

```ts
import Vue from "vue";
import { createPling } from "@plingjs/vue2";

const pling = createPling({
  agent: { config: { limits: { maxTurns: 100 } } },
});

Vue.use(pling.plugin);
```

`Vue.use()` registers three global directives: `v-tool`, `v-scope`, and
`v-record`. They forward their values to the same DOM runtime used by the Vue 3,
React, and vanilla adapters. The adapter does not carry another action registry
or executor.

To run the complete fixture:

```bash
pnpm --filter @plingjs/case-078-vue2-todo-basic dev
```

Open the printed local URL. The page starts with five todos, two of which are
complete.

## 3. Declare what the page can do

The composer has one input action and one submit action:

```vue
<div v-scope="{ id: 'composer', label: '新增待办', role: 'toolbar' }">
  <input
    v-tool="{
      id: 'composer_text',
      desc: '填写要新增的待办内容',
      action: 'fill',
      params: [{ name: 'text', label: '待办内容' }]
    }"
  />
  <button
    v-tool="{
      id: 'composer_submit',
      desc: '把输入框里的内容加进待办列表',
      available: () => Boolean(inputValue.trim())
    }"
  >
    新增
  </button>
</div>
```

`composer_text` declares a fill operation whose value is supplied through
`text`. `composer_submit` keeps the page's existing click handler and reports
whether it can run at the current moment. The `available` function is not a
second validation layer; the business handler still trims the value and refuses
an empty submission.

Each row is both a record and a scope for its actions:

```vue
<li
  v-for="todo in todos"
  :key="todo.id"
  v-record="{ data: todo, label: `待办：${todo.text}` }"
>
  <button v-tool="{ id: `toggle@${todo.id}`, desc: `切换完成状态：${todo.text}` }">
    ✓
  </button>
  <span>{{ todo.text }}</span>
  <button
    v-tool="{
      id: `remove@${todo.id}`,
      desc: `删除待办：${todo.text}（不可逆）`,
      kind: 'danger'
    }"
  >
    ×
  </button>
</li>
```

The stable id in `v-record` and the stable record id in each action keep the
action attached to the right row after list updates. `kind: 'danger'` lets the
runtime and an assistant distinguish an irreversible operation from a reversible
one.

The list scope, the composer scope, and the footer scope are declared with
`v-scope`. Calling `pling.setActiveScopes([...])` exposes the parts the user is
currently working in; actions outside those scopes remain unavailable.

## 4. Expose a read-only view

Counts and row data are useful context, but the assistant must not write through
that context:

```ts
import { ref, computed } from "vue";
import { useAgentState } from "@plingjs/vue2";

const todos = ref<Todo[]>([]);
const remaining = computed(() => todos.value.filter((todo) => !todo.done).length);

useAgentState(
  "todo",
  () => ({
    total: todos.value.length,
    remaining: remaining.value,
    items: todos.value.map(({ id, text, done }) => ({ id, text, done })),
  }),
  { description: "待办列表：总数、未完成数与每一条的内容 / 完成状态" },
);
```

The source function is evaluated whenever a new snapshot is requested, so the
assistant sees the current values rather than a copy captured at mount time.
Writes still go through declared actions. The registration is removed when the
Vue component is destroyed.

For Vuex or a Pinia-compatible store, `useAgentStoreState()` accepts an explicit
field list or a selector. Passing the whole store is intentionally not the
normal path: an assistant should receive a small, intentional view.

## 5. Mount the assistant

The Vue 2 adapter uses the shared vanilla dock instead of maintaining a separate
chat implementation:

```ts
pling.dock({
  title: "Todo 助手",
  quick: [
    "新增一条「写周报」",
    "把第一条待办标记完成",
    "删除「给猫买猫粮」",
  ],
});
```

The dock reads the same registry snapshot and executes through the same core
path. If the application uses a model gateway, pass the agent configuration to
`createPling()` exactly as in the other adapters. A model key must not be placed
in the page bundle; the gateway endpoint is the public boundary.

## 6. API reference

| API | Purpose |
| --- | --- |
| `createPling(options)` | Creates the adapter instance and returns its plugin and shared assistant entry. |
| `Vue.use(pling.plugin)` | Installs `v-tool`, `v-scope`, and `v-record`. |
| `pling.tool(element, options)` | Binds a declared action without a directive. |
| `pling.scope(element, options)` | Binds a region without the directive. |
| `pling.record(element, value)` | Binds a row record without the directive. |
| `pling.dock(options)` | Mounts the shared assistant dock. |
| `useAgentState(key, source, options)` | Registers a live, read-only state view. |
| `useAgentStoreState(key, store, fieldsOrSelector, options)` | Registers an explicit Vuex or Pinia-compatible store view. |

The directive values accept the same action, scope, and record shapes as the
other adapters. The Vue 2 adapter does not expose the Vue 3 model-settings or
debug-inspector components; use the shared dock and runtime telemetry in
production, or build application-specific controls on top of the runtime API.

## 7. Verification

Run the fixture tests:

```bash
pnpm --filter @plingjs/case-078-vue2-todo-basic test
```

The tests check four behaviours:

1. directives place actions, records, and state in one registry snapshot;
2. `fill` followed by submit creates a real todo and updates the read-only view;
3. row actions toggle and delete the intended record;
4. a scripted model session uses the same dock to fill and submit the form.

For a manual check, open the demo and:

1. ask the assistant to add “写周报” and confirm it appears at the end of the list;
2. ask it to complete the first row and confirm the count changes;
3. ask it to delete a row and confirm only that row disappears;
4. reload the page and confirm the fixture starts from its defined initial data.

## 8. Known limitations

- Vue 2.7 is required; Vue 2.6 and earlier are not supported.
- The adapter uses the shared vanilla assistant surface, not the Vue 3
  components for model settings and the debug inspector.
- The fixture keeps state in memory. Persistence, authentication, and provider
  proxying belong to the application or a server-side gateway.
- Drag sorting and virtualised lists are not implemented in this case.
- The page uses render functions to keep the fixture compact. Template syntax
  works as well; the directive values are the same.
