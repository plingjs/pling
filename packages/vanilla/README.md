# @plingjs/vanilla

The framework-free adapter for Pling. Declare actions, records, regions, and
read-only state on ordinary DOM elements, and mount the same assistant UI used
by the Vue and React adapters without depending on either framework.

```bash
npm install @plingjs/vanilla
```

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling();
const todoList = document.querySelector("#todos")!;

pling.scope(todoList, {
  id: "todos",
  label: "Task list",
  role: "list",
});

pling.tool(document.querySelector("#add")!, {
  id: "add_task",
  desc: "Add a task",
});

pling.state("todo", () => ({ total: todos.length }), {
  description: "Current number of tasks",
});

pling.dock({
  title: "Todo assistant",
  quick: ["Add a task", "Complete the first task"],
  debug: { maxCalls: 8 },
});
```

Use `namespace` when several framework islands register the same local action,
record, region, or state ids. Call the unsubscribe function when a dynamic row
unmounts, and `pling.destroy()` when the page is torn down.

Declaring the same element or state key again replaces the previous declaration,
which matches the Vue directive's update lifecycle for rerendered DOM. Calling
an older unsubscribe function afterwards is safe.

## Parity with the Vue adapter

The public runtime supports the same page capabilities as `@plingjs/vue`:

- `pling.tool()` / `pling.action()` for atomic, parameterized, compound, and
  handoff actions.
- `pling.record()`, `pling.scope()`, and read-only `pling.state()` views.
- `pling.declareFeedback()`, `pling.declareTask()`, and `pling.guideTarget()`.
- Page identity, coverage diagnostics, sensitive values, and expectations.
- `pling.dock()` with Chat and Activity, model settings, the read-only debug
  inspector, and `dock`, `sidebar`, or `inline` layouts. Shared continuity also
  adds a Tasks tab for following, taking over, or forking work started in
  another tab or device.
- `pling.surfaceGateway()` plus `createSurfaceAccessPanel()` for governed
  external-Agent access.

The adapter exposes but does not reimplement the shared runtime under
`@plingjs/core`, `@plingjs/dom`, `@plingjs/agent`, and `@plingjs/surface-browser`.

## Documentation

- [Vanilla and jQuery quick start](https://plingjs.dev/vanilla/quick-start-add-pling-to-a-vanilla-page)
- [Vanilla / jQuery adapter](https://plingjs.dev/reference/vanilla-jquery-adapter)
- [Vanilla JavaScript API](https://plingjs.dev/reference/api/vanilla)
- [Full reference source](https://github.com/plingjs/pling/blob/main/content/tutorial/REF-09-vanilla-jquery-adapter.en.md)

Source and issues: [github.com/plingjs/pling](https://github.com/plingjs/pling).

## License

Apache-2.0.
