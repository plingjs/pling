---
title: "Vanilla JS API"
status: navigation
release: 0.1
locale: en
---
<!-- generated:api-index -->

# Vanilla JS API

The DOM-first API for plain JavaScript and jQuery-era pages. Declarations take an element and return an unbind function; the dock is created with pling.dock().

This page lists only `@plingjs/vanilla` entry points, plus the shared-package types used with them.

[API overview](/reference/api/) · [Shared package API](/reference/api/shared)

| Package | Peer dependencies | Version |
| --- | --- | --- |
| `@plingjs/vanilla` | — | `0.1.0-alpha.5` |

The current package version is `0.1.0-alpha.5`; stability is **preview**. This is a pre-1.0 alpha, so a minor release may still change the API.

## Minimal example

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling({ namespace: "todo" });
pling.tool(document.querySelector("#add"), {
  id: "add",
  desc: "添加一条待办",
});
```

## Entry and lifecycle

Create the application runtime, install the adapter, and release its observers.

| API | Kind | Reference |
| --- | --- | --- |
| [createPling](#api-createpling) | Function | [Reference](/reference/vanilla-jquery-adapter) |
| [VanillaPling](#api-vanillapling) | Interface | [Reference](/reference/vanilla-jquery-adapter) |
| [pling.destroy](#api-destroy) | Method | [Reference](/reference/vanilla-jquery-adapter) |

<a id="api-createpling"></a>

### `createPling`

Creates the application-level Pling instance and returns the adapter-specific runtime object.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
createPling(options?: VanillaPlingOptions): VanillaPling
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `ui.locale` | `"en-US" \| "zh-CN" \| "auto" \| string` | No | `en-US` | Language used by the built-in assistant UI. "auto" follows the browser language. |
| `ui.theme` | `"light" \| "dark" \| "auto" \| PlingThemeOverrides` | No | `light` | Theme for the built-in surfaces. An object can override tokens or choose a mode. |
| `ui.theme.mode` | `"light" \| "dark" \| "auto"` | No | `light` | Explicit mode when the theme is an object. "auto" follows the operating-system preference. |
| `ui.theme.tokens` | `Partial<PlingThemeTokens>` | No | — | Overrides individual design tokens such as colours, radii, shadows, and font families. Keys not supplied keep the selected light or dark defaults. |
| `ui.messages` | `PlingCatalogOverrides` | No | — | Adds or replaces message catalog entries for one or more locales. |
| `ui.messages.<locale>` | `Partial<Record<PlingMessageKey, string>>` | No | — | Message overrides for one BCP 47 locale. Missing keys fall back to the built-in catalog. |
| `ui.classNames` | `PlingClassNames` | No | — | Extra class names applied to the built-in chat, dock, launcher, and panel. |
| `ui.classNames.dock` | `string` | No | — | Extra class for the dock shell. |
| `ui.classNames.panel` | `string` | No | — | Extra class for the panel shell. |
| `ui.classNames.launcher` | `string` | No | — | Extra class for the launcher button. |
| `ui.classNames.chat` | `string` | No | — | Extra class for the chat surface. |
| `onWarn` | `(message: string) => void` | No | `console.warn` | Receives development warnings and declaration diagnostics. Defaults to console.warn. |
| `registry` | `Registry` | No | — | Uses an existing action registry instead of creating one. Do not combine it with shared. |
| `shared` | `PlingPage` | No | — | Joins a page runtime shared by several framework islands. registry and scopes are then owned by that page runtime. |
| `namespace` | `string` | No | — | Prefixes action and record ids for this adapter instance, for example add becomes todo/add. |
| `scopes` | `ScopeControllerOptions` | No | — | Overrides visibility and hit-testing behavior. Intended for tests and unusual rendering hosts. |
| `agent` | `AgentSetup` | No | — | Wires the model, hooks, confirmation, continuity, and observability used by built-in assistant surfaces. |
| `derive` | `boolean \| DeriveOptions` | No | `false` | Enables optional L1 derivation from native clickable elements. Disabled by default; derived actions are marked as guesses. |
| `presence` | `boolean \| PresenceOptions` | No | `true` | Controls target highlighting while the agent operates the page. |
| `revealSensitive` | `boolean` | No | `true` | Restores sensitive-value tokens to their real values in the rendered chat only. Model requests and storage keep the tokens. |
| `defaultApproval` | `"danger" \| "kind"` | No | `"danger"` | Sets the declaration-time default when a tool omits confirm. "danger" asks only for danger actions; "kind" uses the risk level of every action. |

**Returns**

The adapter instance. Vue 3 and React return PlingElement; Vue 2.7 and Vanilla return VanillaPling.

**Defaults**

- No declaration means no action; derive is off by default.
- Presence is on by default.
- revealSensitive is true by default.

**Example 1 · Vanilla setup with one declared action**

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling({ namespace: "todo" });
pling.tool(document.querySelector("#add"), {
  id: "add",
  desc: "添加一条待办",
  kind: "write",
});
```

**Example 2 · Route model calls through a same-origin gateway**

```ts
const pling = createPling({
  agent: {
    config: {
      baseUrl: "/llm/v1",
      model: "gpt-4.1-mini",
    },
    trace: true,
  },
});
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


<a id="api-vanillapling"></a>

### `VanillaPling`

The DOM-first runtime used by Vanilla JS and Vue 2.7. It exposes declarations, feedback, task routing, page identity, coverage, the dock, and the Surface gateway.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
interface VanillaPling extends VanillaHost {
  feedback: FeedbackCollector;
  page: PageTracker;
  task: PlingTaskController;
  ask(prompt: string, options?: PlingAskOptions): Promise<void>;
  tool(element: Element, options: ToolOptions): () => void;
  action(options: ActionOptions): () => void;
  record(element: Element, value: RecordValue | null | undefined): () => void;
  scope(element: Element, options: ScopeOptions): () => void;
  state(key: string, source: StateSource, options?: StateOptions | string): () => void;
  declareFeedback(element: Element, value: FeedbackValue | readonly FeedbackValue[]): () => void;
  declareTask(element: HTMLElement, value: TaskValue): () => void;
  guideTarget(element: Element, id: string): () => void;
  setActiveScopes(scopes: Iterable<string>): void;
  dock(options?: VanillaDockOptions): VanillaDock;
  surfaceGateway(options: VanillaSurfaceGatewayOptions): VanillaSurfaceGateway;
  inspectCoverage(root?: Element | null): CoverageReport;
  derived(): DeriveController | null;
  destroy(): void;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `feedback` | `FeedbackCollector` | No | — | Page-level feedback collector, including ARIA validation messages. |
| `page` | `PageTracker` | No | — | Tracks path, title, router-like identity, and allowlisted query parameters. |
| `task` | `PlingTaskController` | No | — | Task routing controller shared by declareTask and the dock. |
| `ask` | `(prompt: string, options?: PlingAskOptions) => Promise<void>` | No | — | Routes a human-authored task to a mounted assistant surface. |
| `tool` | `(element: Element, options: ToolOptions) => () => void` | No | — | Declares an element action and returns an unbind function. |
| `action` | `(options: ActionOptions) => () => void` | No | — | Declares an action with no DOM element. |
| `record` | `(element: Element, value: RecordValue \| null \| undefined) => () => void` | No | — | Declares a row record and returns an unbind function. |
| `scope` | `(element: Element, options: ScopeOptions) => () => void` | No | — | Declares a page region and returns an unbind function. |
| `state` | `(key: string, source: StateSource, options?: StateOptions \| string) => () => void` | No | — | Exposes a read-only state view and returns an unregister function. |
| `declareFeedback` | `(element: Element, value: FeedbackValue \| readonly FeedbackValue[]) => () => void` | No | — | Declares user-visible feedback without creating an action. |
| `declareTask` | `(element: HTMLElement, value: string \| TaskOptions) => () => void` | No | — | Turns an element into a human-facing task entrance. |
| `guideTarget` | `(element: Element, id: string) => () => void` | No | — | Highlights a handoff target without registering it as an action. |
| `setActiveScopes` | `(scopes: Iterable<string>) => void` | No | — | Overrides the active region set. |
| `dock` | `(options?: VanillaDockOptions) => VanillaDock` | No | — | Mounts the native floating assistant and returns its controller. |
| `surfaceGateway` | `(options: VanillaSurfaceGatewayOptions) => VanillaSurfaceGateway` | No | — | Creates an external-Agent Surface gateway over an explicit capability allowlist. |
| `inspectCoverage` | `(root?: Element \| null) => CoverageReport` | No | — | Scans a root for interactive controls without declarations. It never registers actions. |
| `derived` | `() => DeriveController \| null` | No | — | Returns the optional L1 deriver. |
| `destroy` | `() => void` | No | — | Unbinds all declarations and destroys every mounted dock. |

**Example 1 · Declare and release a tool**

```ts
const unbind = pling.tool(button, { desc: "删除当前项", kind: "danger" });

// Later, when the row is removed:
unbind();
```

**Example 2 · Wire the complete page runtime**

```ts
const pling = createPling({
  agent: { config: { baseUrl: "/llm/v1", model: "your-model" } },
  page: { queryKeys: ["tab"] },
});

pling.declareFeedback(field, { message: "名称不能为空", field: "name" });
pling.declareTask(document.querySelector("#ask"), "检查当前订单");
pling.dock({ debug: true, modelSettings: "readonly" });
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


<a id="api-destroy"></a>

### `pling.destroy`

Stops observers, derived actions, scopes, presence, UI subscriptions, and mounted assistant surfaces.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.destroy(): void
```

**Parameters**

None.

**Example 1 · Release the runtime**

```ts
window.addEventListener("pagehide", () => pling.destroy(), { once: true });
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


## Page declarations

Declare actions, records, regions, state, feedback, task entrances, and sensitive values.

| API | Kind | Reference |
| --- | --- | --- |
| [Element action](#api-element-action) | Declaration | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [Function-level action](#api-function-action) | Declaration | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [Region](#api-region) | Declaration | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [Record](#api-record) | Declaration | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [Read-only state](#api-state) | Declaration | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [Page feedback](#api-feedback) | Declaration | [Reference](/reference/vanilla-jquery-adapter) |
| [Task entrance](#api-task-entry) | Declaration | [Reference](/reference/vanilla-jquery-adapter) |
| [Guide target](#api-guide-target) | Declaration | [Reference](/reference/vanilla-jquery-adapter) |
| [sensitive](#api-sensitive) | Function | [Reference](/reference/core-declarations-actions-records-regions-state) |

<a id="api-element-action"></a>

### `Element action`

Declares what a control does. The description is the model's only explanation; execution still goes through availability, approval, and expectations.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.tool(element: Element, options: ToolOptions): () => void
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `element` | `Element` | Yes | — | Element whose action should be exposed. |
| `options` | `ToolOptions` | Yes | — | Action declaration, including the primitive override and optional injected runner. |

**Example 1 · Vanilla declaration**

```ts
pling.tool(document.querySelector("#add"), {
  id: "add",
  desc: "添加一条待办",
  run: () => add(),
});
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-function-action"></a>

### `Function-level action`

Registers a business operation that has no dedicated DOM control.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.action(options: ActionOptions): () => void
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `options` | `ActionOptions` | Yes | — | An action implemented in code rather than bound to a DOM control. |

**Example 1 · Register an action**

```ts
pling.action({
  id: "clear_completed",
  desc: "清除所有已完成待办",
  run: () => clearCompleted(),
});
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-region"></a>

### `Region`

Declares a structural region and its reachability. Regions explain context; they are not permission boundaries.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.scope(element: Element, options: ScopeOptions): () => void
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `element` | `Element` | Yes | — | Container element for the region. |
| `options` | `ScopeOptions` | Yes | — | Region id and optional model-facing metadata. |

**Example 1 · Describe a region**

```ts
pling.scope(document.querySelector("#todos"), {
  id: "todos",
  label: "待办列表",
  role: "list",
});
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-record"></a>

### `Record`

Gives one row a stable identity and a bounded set of readable fields. Records are read-only.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.record(element: Element, value: RecordValue | null | undefined): () => void
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `element` | `Element` | Yes | — | Element that represents the row. |
| `value` | `RecordValue \| null \| undefined` | Yes | — | The row object or an explicit record envelope. |

**Example 1 · Expose a row**

```ts
pling.record(rowElement, todo);
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-state"></a>

### `Read-only state`

Exposes a derived view of current UI state. State has no setter; writes must be declared as actions.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.state(key: string, source: StateSource, options?: StateOptions | string): () => void
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `key` | `string` | Yes | — | Stable state-view name used in page context and diagnostics. |
| `source` | `unknown \| (() => unknown) \| Ref<unknown> \| Record<string, unknown>` | Yes | — | A value, ref, or read function. Prefer a function so the snapshot reflects current state. |
| `options` | `StateOptions \| string` | No | — | A description object or a description string. Name the view and explain what it means. |

**Example 1 · Expose filters and counts**

```ts
pling.state("todo", () => ({
  filter: currentFilter,
  total: todos.length,
}), { description: "当前筛选与总数" });
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-feedback"></a>

### `Page feedback`

Publishes user-visible feedback or a short page-level explanation without turning it into an action.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.declareFeedback(element: Element, value: FeedbackValue | readonly FeedbackValue[]): () => void
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `element` | `Element` | Yes | — | Element that anchors the feedback and supplies its region. |
| `value` | `FeedbackValue \| readonly FeedbackValue[]` | Yes | — | A string, or an object with message, field, severity, scope, and id. Use functions for fields that change. |

**Example 1 · Expose a form error**

```ts
pling.declareFeedback(field, {
  message: error,
  field: "email",
  severity: "error",
});
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


<a id="api-task-entry"></a>

### `Task entrance`

Routes a human-authored instruction to the mounted assistant. It is not exposed to the model as an action.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.declareTask(element: HTMLElement, value: string | TaskOptions): () => void
pling.ask(prompt: string, options?: PlingAskOptions): Promise<void>
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `element` | `HTMLElement` | Yes | — | Element that behaves as the task entrance. |
| `value` | `string \| TaskOptions` | Yes | — | A prompt string, or an object with prompt, surface, and disabled. |

**Example 1 · Route a human task**

```ts
pling.declareTask(document.querySelector("#ask"), {
  prompt: "整理今天的待办并标出最紧急的一项",
  surface: "dock",
});
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


<a id="api-guide-target"></a>

### `Guide target`

Highlights a non-action target while a person completes a handoff step.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.guideTarget(element: Element, id: string): () => void
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `element` | `Element` | Yes | — | Element to highlight during the handoff step. |
| `id` | `string` | Yes | — | Guide target id referenced by a HandoffStep.highlight value. |

**Example 1 · Highlight a handoff target**

```ts
pling.guideTarget(document.querySelector("#captcha"), "captcha");
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


<a id="api-sensitive"></a>

### `sensitive`

Marks a value for outbound masking, tokenization, or a hint while keeping the field name visible.

**Imports**

`@plingjs/core` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
sensitive<T>(value: T, options?: SensitivityMode | SensitiveOptions): SensitiveValue<T>
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `value` | `T` | Yes | — | Value that enters page context and the model transcript. |
| `options` | `"masked" \| "hidden" \| SensitiveOptions` | No | `"masked"` | Controls whether the model sees a placeholder or no value. The real value remains in the browser. |

**Example 1 · Mask a phone number**

```ts
const phone = sensitive(customer.phone, "masked");
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


## Shared option types

The option shapes referenced by declarations. Adapter aliases are listed where the name differs.

| API | Kind | Reference |
| --- | --- | --- |
| [ToolOptions](#api-tooloptions) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [ScopeOptions](#api-scopeoptions) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [RecordValue](#api-recordvalue) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [State options](#api-stateoptions) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [AgentSetup](#api-agentsetup) | Type | [Reference](/reference/agent-runtime-sessions-context-limits) |
| [Kind](#api-kind) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [ParamDeclaration](#api-paramdeclaration) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [Expectation](#api-expectation) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [HandoffStep](#api-handoffstep) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [FlowStep](#api-flowstep) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [RegionRole](#api-regionrole) | Type | [Reference](/reference/core-declarations-actions-records-regions-state) |
| [PlingUiOptions](#api-plinguioptions) | Type | [Reference](/reference/ui-messages-theme-locale) |
| [ModelSettingsSetting](#api-modelsettingssetting) | Type | [Reference](/reference/vanilla-jquery-adapter) |

<a id="api-tooloptions"></a>

### `ToolOptions`

The action declaration shape shared by every adapter.

**Imports**

`@plingjs/vanilla` · `@plingjs/core`

**Signature**

```ts
// Vanilla JS
type ToolOptions = AtomicToolOptions | ParamsToolOptions
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `desc` | `string` | Yes | — | Required model-facing description of what the control or operation does. This is the primary signal used to select the tool. |
| `id` | `string` | No | `generated once per binding` | Stable action id. Omit only for one-off controls; list rows and flows should use stable ids. |
| `kind` | `"read" \| "write" \| "danger"` | No | `write` | Risk level used for approval and auditing. Omitted values are fail-closed and treated as write. |
| `confirm` | `boolean \| "always"` | No | `derived from kind` | Overrides approval derivation. false skips confirmation, true requires it, and always never offers a persistent allow option. |
| `action` | `"click" \| "fill" \| "select" \| "press" \| "hover"` | No | `inferred from element` | Overrides primitive inference. By default form inputs use fill and other elements use click. |
| `key` | `string` | No | `Enter` | Key used by an action whose primitive is press. |
| `scope` | `string` | No | `nearest scope` | Explicit region id. Omitted values inherit the nearest declared scope. |
| `fidelity` | `"high" \| "auto" \| "low"` | No | `inferred` | Declares how trustworthy the execution target is. Setting it stops automatic target relocation. |
| `target` | `string` | No | — | CSS selector, scoped to the declared element, used to choose the concrete target. |
| `autoTarget` | `boolean` | No | `true` | Automatically locates a unique native control inside the declared element. |
| `available` | `() => boolean \| string \| undefined` | No | — | Business precondition checked before the action appears as available. A returned string is shown to the model as the reason. |
| `expect` | `Expectation` | No | — | Success criterion checked after execution. Failure produces EXPECTATION_FAILED instead of a false success. |
| `handoff` | `boolean \| string \| HandoffOptions` | No | — | Hands the step to the user instead of simulating it. The boolean or string form supplies the reason. |
| `params` | `ParamDeclaration` | Conditional | — | Parameter schema for the parameterized form. When present, run receives the validated parameter object rather than a single primitive value. |
| `run` | `(valueOrArgs) => void \| Promise<void>` | No | — | Injected implementation. Atomic actions receive the primitive value; parameterized actions receive the full argument object. Ignored when steps is present. |
| `steps` | `readonly FlowStep[]` | No | — | Turns the declaration into a single model-facing flow that executes registered action ids in order. Do not combine it with run. |

**Type shape**

```ts
interface ToolOptionsBase {
  desc: string;
  id?: string;
  kind?: "read" | "write" | "danger";
  confirm?: boolean | "always";
  action?: "click" | "fill" | "select" | "press" | "hover";
  key?: string;
  scope?: string;
  fidelity?: Fidelity;
  target?: string;
  autoTarget?: boolean;
  available?: () => boolean | string | undefined;
  expect?: Expectation;
  handoff?: boolean | string | { reason?; expect?; steps?; timeout? };
}

type ToolOptions =
  | { params?: undefined; run?: (value?: unknown) => void | Promise<void> }
  | { params: ParamDeclaration; run?: (args: Record<string, unknown>) => void | Promise<void> };
```

**Example 1 · Parameterized declaration**

```ts
pling.tool(button, {
  id: "move_task",
  desc: "把待办移动到指定位置",
  params: [{ name: "position", label: "新位置", type: "number", min: 1 }],
  run: ({ position }) => moveTask(Number(position)),
});
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-scopeoptions"></a>

### `ScopeOptions`

The region declaration shape. Vue 3 exposes the equivalent value as ScopeValue.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
interface ScopeOptions {
  id: string;
  label?: string;
  description?: string;
  role?: RegionRole;
  parent?: string;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `id` | `string` | Yes | — | Stable region id. It is written to the DOM and inherited by descendant declarations. |
| `label` | `string` | No | — | Short model-facing name, for example 待办列表. |
| `description` | `string` | No | — | Explains what the region is for and when actions inside it apply. |
| `role` | `RegionRole` | No | — | Structural role such as main, dialog, toolbar, or list. It affects reading order and context, not permissions. |
| `parent` | `string` | No | — | Explicit parent region id for portals, overlays, or detach-to-body cases. |

**Example 1 · Region metadata**

```ts
const scope = {
  id: "orders",
  label: "订单列表",
  description: "当前筛选结果，每行可以打开或删除",
  role: "list",
  parent: "main",
};
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-recordvalue"></a>

### `RecordValue`

A row value or a full record declaration with explicit id, label, and fields.

**Imports**

`@plingjs/core` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
type RecordValue =
  | object
  | {
      data: object;
      id?: string | number;
      label?: string;
      fields?: Record<string, unknown>;
    }
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `plain object.id \| key` | `string \| number` | No | — | Default primary key when the row itself is passed as a plain object. |
| `envelope.data` | `object` | Conditional | — | Row data wrapped in the explicit record envelope. |
| `envelope.id` | `string \| number` | No | — | Overrides the primary key when the field is not named id or key. |
| `envelope.label` | `string` | No | — | Human- and model-readable row label. |
| `envelope.fields` | `Record<string, unknown>` | No | — | Allowlist of fields visible to the model. Without it, all row fields except the primary key are exposed. |

**Example 1 · Explicit field allowlist**

```ts
const value = {
  data: order,
  id: order.code,
  label: `订单 ${order.code}`,
  fields: { customer: order.customer, total: order.total },
};
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-stateoptions"></a>

### `State options`

Optional description for a read-only state view.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
interface StateOptions { description?: string }
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `description` | `string` | No | — | Explains the state view and its units or bounds. Describe a view, not the entire store. |

**Example 1 · Describe a bounded view**

```ts
{ description: "当前筛选项、总条数与未完成条数" }
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-agentsetup"></a>

### `AgentSetup`

Application-level runtime options: model overrides, hooks, gates, event handling, trace, and continuity.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
type AgentSetup = Omit<AgentRuntimeOptions, "config" | "registry" | "gate"> & {
  config?: AgentConfigOverrides;
  gate?: () => boolean;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `config` | `AgentConfigOverrides` | No | — | Partial model and runtime configuration. Omitted fields are read from VITE_AGENT_* environment variables or framework defaults. |
| `llm` | `Llm` | No | — | Injects the model call function. Use it for a test model, a server proxy, or a non-OpenAI-compatible transport. |
| `responseLocale` | `string \| (() => string)` | No | — | Locale used when composing the response-language instruction. A function is re-read before each model request. |
| `telemetry` | `Telemetry` | No | — | Collects token, duration, cost, and retry metrics for the current runtime. |
| `trace` | `boolean \| AgentTraceOptions` | No | `false` | Keeps a bounded in-memory trace of model requests for the read-only inspector. Disabled by default. |
| `settle` | `() => Promise<void>` | No | — | Replaces the page-settle wait used between actions. Most useful in deterministic tests and non-browser hosts. |
| `hooks` | `HookRegistry` | No | — | Tool lifecycle hooks shared by every surface created from this application runtime. |
| `onEvent` | `(event: SessionEvent) => void` | No | — | Receives the same session event stream that powers the chat and activity views. |
| `onApproval` | `(pending: PendingApproval \| null) => void` | No | — | Called when an approval request appears or clears. Use it to connect a custom approval UI. |
| `onHandoff` | `(pending: PendingHandoff \| null) => void` | No | — | Called when a human-handoff request appears or clears. |
| `policy` | `ConfirmGate` | No | — | Replaces the default approval gate. When provided, the built-in gate and chat approval buttons are not used. |
| `approvalTimeoutMs` | `number` | No | `60000` | Time to wait for a human approval before treating it as denied. |
| `handoffTimeoutMs` | `number` | No | `300000` | Default time to wait for a human handoff. A tool-level handoff.timeout overrides it. |
| `handoff` | `HandoffGate` | No | — | Replaces the built-in handoff queue with a custom channel. |
| `id` | `string` | No | — | Stable session id for multi-session hosts. |
| `onLeaseLost` | `() => void` | No | — | Called when another tab or host takes over the shared session lease. |
| `continuity` | `ContinuitySetting` | No | — | Enables bounded conversation continuity across full-page navigation. "tab" uses sessionStorage. Omit to disable it. |
| `gate` | `() => boolean` | No | `true` | Returns false to disable the built-in confirmation channel for this application. Defaults to enabled. |

**Example 1 · Application-level assistant setup**

```ts
const pling = createPling({
  agent: { config: { limits: { maxTurns: 12 } }, trace: true },
});
```

**Canonical reference**

[Open the corresponding reference](/reference/agent-runtime-sessions-context-limits)


<a id="api-kind"></a>

### `Kind`

The action risk level used by approval policy.

**Imports**

`@plingjs/core`

**Signature**

```ts
// Vanilla JS
type Kind = "read" | "write" | "danger"
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `read` | `"read"` | No | — | No business state change. Visibility, navigation, and inspection belong here. |
| `write` | `"write"` | No | — | Changes business state but is not destructive or irreversible. |
| `danger` | `"danger"` | No | — | Destructive, irreversible, or high-impact. Approval defaults to stricter handling. |

**Example 1 · Choose a risk level**

```ts
pling.tool(deleteButton, { desc: "删除此订单", kind: "danger" });
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-paramdeclaration"></a>

### `ParamDeclaration`

Array shorthand or JSON Schema used to validate action arguments.

**Imports**

`@plingjs/core`

**Signature**

```ts
// Vanilla JS
type ParamDeclaration = readonly ToolParam[] | JsonSchema
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `[].name` | `string` | Yes | — | Argument key received by run and visible to the model. |
| `[].label` | `string` | Yes | — | Required explanation of the argument. It is the model's only semantic hint. |
| `[].type` | `"string" \| "number" \| "boolean"` | No | `"string"` | Argument type. Includes coercion from obvious string forms and rejects invalid values. |
| `[].optional` | `boolean` | No | `false` | Marks the argument optional. Arguments are required by default. |
| `[].values` | `readonly (string \| number)[]` | No | — | Closed static value set. Use it when the model must choose from known values. |
| `[].options` | `() => readonly ParamOption[]` | No | — | Dynamic value set, re-read for each snapshot and execution. |
| `[].min \| [].max` | `number \| (() => number)` | No | — | Numeric bounds for number arguments, including dynamic bounds. |
| `[].minLength \| [].maxLength` | `number` | No | — | String length bounds. |
| `[].pattern` | `RegExp \| string` | No | — | Regular-expression constraint for a string argument. |
| `[].format` | `"date"` | No | — | Semantic format validation. A date must be a real calendar date. |
| `JSON Schema.type` | `"object"` | Conditional | `"object"` | The direct JSON Schema form must describe an object. |
| `JSON Schema.properties` | `Record<string, unknown>` | No | — | Property schemas for the direct JSON Schema form. |
| `JSON Schema.required` | `string[]` | No | — | Required property names for the direct JSON Schema form. |

**Example 1 · Compact parameter declaration**

```ts
const params = [
  { name: "orderId", label: "订单号", pattern: /^SO-\d{4}$/ },
  { name: "note", label: "新备注", maxLength: 200 },
  { name: "notify", label: "是否通知客户", type: "boolean", optional: true },
];
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-expectation"></a>

### `Expectation`

A success condition checked after an action finishes.

**Imports**

`@plingjs/core`

**Signature**

```ts
// Vanilla JS
interface Expectation {
  desc?: string;
  check(): boolean | Promise<boolean>;
  timeout?: number;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `desc` | `string` | No | — | Human-readable statement of the expected outcome. It is included in success and failure receipts. |
| `check` | `() => boolean \| Promise<boolean>` | Yes | — | Predicate evaluated after execution. Exceptions remain developer errors and are not swallowed. |
| `timeout` | `number` | No | `2000` | Maximum wait in milliseconds before reporting EXPECTATION_FAILED. |

**Example 1 · Verify a new row exists**

```ts
const expect = {
  desc: "新待办出现在列表中",
  check: () => todos.some((todo) => todo.text === "准备发布"),
  timeout: 3000,
};
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-handoffstep"></a>

### `HandoffStep`

One instruction shown to a person during human handoff.

**Imports**

`@plingjs/core`

**Signature**

```ts
// Vanilla JS
interface HandoffStep {
  text: string;
  highlight?: string;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `text` | `string` | Yes | — | Instruction shown to the person who takes over. |
| `highlight` | `string` | No | — | Optional guide-target id or action id to highlight while the step is active. |

**Example 1 · Guide a human step**

```ts
const steps = [
  { text: "填写短信验证码", highlight: "captcha" },
  { text: "点击提交", highlight: "submit" },
];
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-flowstep"></a>

### `FlowStep`

One step in a compound action. Flow steps are not a second execution channel.

**Imports**

`@plingjs/core`

**Signature**

```ts
// Vanilla JS
interface FlowStep {
  action: string;
  args?: Record<string, unknown> | ((params: Record<string, unknown>) => Record<string, unknown>);
  expect?: Expectation;
  desc?: string;
  optional?: boolean;
  idempotent?: boolean;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `action` | `string` | Yes | — | Registered action id to execute. It may contain {{parameter}} placeholders. |
| `args` | `Record<string, unknown> \| ((params) => Record<string, unknown>)` | No | — | Step arguments. Strings may reference flow parameters; a function receives the complete parameter object. |
| `expect` | `Expectation` | No | — | Overrides the step action's own success criterion. |
| `desc` | `string` | No | — | Human-readable step description used in progress and receipts. |
| `optional` | `boolean` | No | `false` | A failed optional step is skipped instead of aborting the flow. |
| `idempotent` | `boolean` | No | `false` | Allows safe retry after an execution or expectation failure. Pre-execution failures are always retryable. |

**Example 1 · Reference a parameter in a step**

```ts
const steps = [
  { action: "edit@order:{{orderId}}", desc: "打开订单" },
  { action: "dialog_note", args: { text: "{{note}}" }, desc: "填写备注" },
  { action: "dialog_save", desc: "保存" },
];
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-regionrole"></a>

### `RegionRole`

The structural role of a region.

**Imports**

`@plingjs/core` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
type RegionRole =
  | "page"
  | "header"
  | "nav"
  | "main"
  | "aside"
  | "section"
  | "form"
  | "dialog"
  | "toolbar"
  | "list"
  | "footer"
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `role` | `"page" \| "header" \| "nav" \| "main" \| "aside" \| "section" \| "form" \| "dialog" \| "toolbar" \| "list" \| "footer"` | Yes | — | Adds structural context for disambiguating actions with similar names. It does not grant or restrict permissions. |

**Example 1 · Disambiguate two confirm buttons**

```ts
pling.scope(dialog, { id: "edit_dialog", role: "dialog", label: "编辑订单" });
pling.scope(toolbar, { id: "bulk_toolbar", role: "toolbar", label: "批量操作" });
```

**Canonical reference**

[Open the corresponding reference](/reference/core-declarations-actions-records-regions-state)


<a id="api-plinguioptions"></a>

### `PlingUiOptions`

Locale, theme, message overrides, and class names for the shared assistant UI.

**Imports**

`@plingjs/ui` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
interface PlingUiOptions {
  locale?: PlingLocale;
  theme?: PlingTheme;
  messages?: PlingCatalogOverrides;
  classNames?: PlingClassNames;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `locale` | `"en-US" \| "zh-CN" \| "auto" \| string` | No | `en-US` | Language used by the built-in assistant UI. "auto" follows the browser language. |
| `theme` | `"light" \| "dark" \| "auto" \| PlingThemeOverrides` | No | `light` | Theme for the built-in surfaces. An object can override tokens or choose a mode. |
| `theme.mode` | `"light" \| "dark" \| "auto"` | No | `light` | Explicit mode when the theme is an object. "auto" follows the operating-system preference. |
| `theme.tokens` | `Partial<PlingThemeTokens>` | No | — | Overrides individual design tokens such as colours, radii, shadows, and font families. Keys not supplied keep the selected light or dark defaults. |
| `messages` | `PlingCatalogOverrides` | No | — | Adds or replaces message catalog entries for one or more locales. |
| `messages.<locale>` | `Partial<Record<PlingMessageKey, string>>` | No | — | Message overrides for one BCP 47 locale. Missing keys fall back to the built-in catalog. |
| `classNames` | `PlingClassNames` | No | — | Extra class names applied to the built-in chat, dock, launcher, and panel. |
| `classNames.dock` | `string` | No | — | Extra class for the dock shell. |
| `classNames.panel` | `string` | No | — | Extra class for the panel shell. |
| `classNames.launcher` | `string` | No | — | Extra class for the launcher button. |
| `classNames.chat` | `string` | No | — | Extra class for the chat surface. |

**Example 1 · Chinese UI with a token override**

```ts
const ui = {
  locale: "zh-CN",
  theme: { mode: "light", tokens: { colorPrimary: "#0b6bcb" } },
  classNames: { dock: "product-assistant" },
};
```

**Canonical reference**

[Open the corresponding reference](/reference/ui-messages-theme-locale)


<a id="api-modelsettingssetting"></a>

### `ModelSettingsSetting`

Controls whether the activity view exposes application-managed or user-supplied model settings.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
type ModelSettingsSetting =
  | "off"
  | "readonly"
  | "byok"
  | {
      mode: "off" | "readonly" | "byok";
      persist?: "memory" | "session";
    }
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `mode` | `"off" \| "readonly" \| "byok"` | Yes | — | Off hides model settings; readonly displays application-managed settings; byok permits user-entered endpoint, model, and key. |
| `persist` | `"memory" \| "session"` | No | `memory` | For byok, keeps entered settings for the runtime only or in sessionStorage until the tab closes. Storage is never used for application-managed mode. |

**Example 1 · Allow BYOK on a trusted page**

```ts
createPling({
  agent: { modelSettings: { mode: "byok", persist: "session" } },
});
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


## Assistant surfaces

Mounted conversation and inspection surfaces. They render the shared runtime; they do not create a second agent.

| API | Kind | Reference |
| --- | --- | --- |
| [VanillaDock](#api-vanilladock) | Interface | [Reference](/reference/vanilla-jquery-adapter) |
| [createPlingUi](#api-createplingui) | Function | [Reference](/reference/ui-messages-theme-locale) |

<a id="api-vanilladock"></a>

### `VanillaDock`

The DOM dock controller returned by pling.dock(): element, runtime, open, close, toggle, isOpen, destroy.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.dock(options?: VanillaDockOptions): VanillaDock
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `title` | `string` | No | — | Assistant title. |
| `placeholder` | `string` | No | — | Composer placeholder. |
| `emptyHint` | `string` | No | — | Empty-state copy. |
| `quick` | `readonly string[]` | No | — | Suggested prompts. |
| `defaultOpen` | `boolean` | No | `false` | Whether the dock starts open. |
| `config` | `AgentConfigOverrides` | No | — | Dock-level model overrides. |
| `llm` | `Llm` | No | — | Injected model function. |
| `hooks` | `HookRegistry` | No | — | Dock-level tool hooks. |
| `gate` | `() => boolean` | No | — | Confirmation-channel switch. |
| `registry` | `Registry` | No | — | Registry to operate. Defaults to this Pling instance. |
| `onSessionEvent` | `(event: SessionEvent) => void` | No | — | Session event callback. |
| `onOpenChange` | `(open: boolean) => void` | No | — | Called when the dock opens or closes. |
| `navigate` | `(href: string) => void` | No | `window.location.replace` | Post-task navigation implementation. |
| `surfaceId` | `string` | No | `"dock"` | Surface id registered with the task router so pling.ask({ surface }) can target this dock. |
| `layout` | `"dock" \| "sidebar" \| "inline"` | No | `"dock"` | Floating corner, viewport-edge sidebar, or a permanently visible panel mounted in the page. |
| `sidebarMode` | `"overlay" \| "fused"` | No | `"overlay"` | Sidebar layers above the page or participates in the application grid. Applies only when layout is sidebar. |
| `side` | `"left" \| "right"` | No | `"right"` | Sidebar edge when layout is sidebar. |
| `launcherPlacement` | `"bottom" \| "center"` | No | `"bottom"` | Position of the collapsed sidebar launcher. |
| `launcherLabel` | `string` | No | — | Custom label for the closed launcher. |
| `mount` | `Element` | No | `document.body` | Mount target for the assistant shell. Defaults to document.body. |
| `debug` | `boolean \| AgentTraceOptions` | No | `false` | Shows the read-only request inspector in the Activity tab and bounds retained calls. |
| `modelSettings` | `ModelSettingsSetting` | No | `"off"` | Shows application-managed settings or permits BYOK in the Activity tab. |
| `return.element` | `HTMLElement` | No | — | Root element owned by the dock. |
| `return.runtime` | `AgentRuntime` | No | — | Runtime driving the dock conversation. |
| `return.open()` | `void` | No | — | Opens the dock. |
| `return.close()` | `void` | No | — | Closes the dock while preserving its conversation. |
| `return.toggle()` | `void` | No | — | Toggles the open state. |
| `return.isOpen()` | `boolean` | No | — | Returns the current open state. |
| `return.destroy()` | `void` | No | — | Removes the dock and releases its runtime resources. |

**Example 1 · Mount and control the native dock**

```ts
const dock = pling.dock({
  title: "待办助手",
  defaultOpen: false,
  onOpenChange: (open) => console.log(open),
});

// Later:
dock.open();
// On teardown:
dock.destroy();
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


<a id="api-createplingui"></a>

### `createPlingUi`

Creates the shared locale, theme, and message controller behind a built-in assistant surface.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
createPlingUi(options?: PlingUiOptions, defaultLocale?: string): VanillaUiController
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `locale` | `"en-US" \| "zh-CN" \| "auto" \| string` | No | `en-US` | Language used by the built-in assistant UI. "auto" follows the browser language. |
| `theme` | `"light" \| "dark" \| "auto" \| PlingThemeOverrides` | No | `light` | Theme for the built-in surfaces. An object can override tokens or choose a mode. |
| `theme.mode` | `"light" \| "dark" \| "auto"` | No | `light` | Explicit mode when the theme is an object. "auto" follows the operating-system preference. |
| `theme.tokens` | `Partial<PlingThemeTokens>` | No | — | Overrides individual design tokens such as colours, radii, shadows, and font families. Keys not supplied keep the selected light or dark defaults. |
| `messages` | `PlingCatalogOverrides` | No | — | Adds or replaces message catalog entries for one or more locales. |
| `messages.<locale>` | `Partial<Record<PlingMessageKey, string>>` | No | — | Message overrides for one BCP 47 locale. Missing keys fall back to the built-in catalog. |
| `classNames` | `PlingClassNames` | No | — | Extra class names applied to the built-in chat, dock, launcher, and panel. |
| `classNames.dock` | `string` | No | — | Extra class for the dock shell. |
| `classNames.panel` | `string` | No | — | Extra class for the panel shell. |
| `classNames.launcher` | `string` | No | — | Extra class for the launcher button. |
| `classNames.chat` | `string` | No | — | Extra class for the chat surface. |
| `defaultLocale` | `string` | No | `en-US` | Fallback locale used when ui.locale is not supplied. |

**Example 1 · Create a standalone UI controller**

```ts
const ui = createPlingUi({ locale: "zh-CN", theme: "auto" });
ui.setTheme("dark");
console.log(ui.t("chat.send"));
```

**Canonical reference**

[Open the corresponding reference](/reference/ui-messages-theme-locale)


## External Agent Surface

Vue wrappers for exposing declared capabilities through a Surface gateway. They manage credentials and transport; the capability allowlist and human approval stay in the application.

| API | Kind | Reference |
| --- | --- | --- |
| [pling.surfaceGateway](#api-createsurfacegateway) | Method | [Reference](/reference/vanilla-jquery-adapter) |
| [createSurfaceAccessPanel](#api-createsurfaceaccesspanel) | Function | [Reference](/reference/vanilla-jquery-adapter) |

<a id="api-createsurfacegateway"></a>

### `pling.surfaceGateway`

Creates the plain-DOM Surface gateway controller for an explicit capability allowlist. It shares the page registry and never infers capabilities from the DOM.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
pling.surfaceGateway(options: VanillaSurfaceGatewayOptions): VanillaSurfaceGateway
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `app` | `string` | Yes | — | Stable application name sent in the bridge hello. |
| `expose` | `SurfaceExpose` | Yes | — | Explicit capability allowlist. The adapter never infers capabilities from the DOM or registry. |
| `mode` | `"public-demo" \| "bff"` | Yes | — | public-demo creates a page session from the browser; bff requires getPageSession backed by the application server. |
| `gatewayUrl` | `string` | No | — | Gateway origin for public-demo mode. |
| `getPageSession` | `() => Promise<SurfacePageSession>` | No | — | Required in bff mode. The server verifies the user session and returns a short-lived page session. |
| `gatewayClient` | `SurfaceGatewayClient` | No | — | Injected HTTP client for tests or a custom BFF contract. |
| `approval` | `SurfaceApprovalSource & { confirm?: Confirm }` | No | — | Human approval source shared with the Surface bridge. |
| `confirm` | `Confirm \| null` | No | — | Confirmation function used by the Surface executor. Defaults to approval.confirm, then null (fail closed). |
| `autoConnect` | `boolean` | No | `true` | Connects immediately when true. |
| `autoClaim` | `boolean` | No | `true (public-demo only)` | Claims an Agent token automatically. Defaults to true only in public-demo mode. |
| `agentId` | `string` | No | — | Agent id recorded when claiming a public-demo pairing. |
| `tenantId` | `string` | No | — | Optional tenant hint for the public-demo page-session endpoint. |
| `clientKey` | `string` | No | — | Optional client hint for the public-demo page-session endpoint. |
| `reconnectMs` | `number` | No | `1500` | Delay before reconnecting the page WebSocket. |
| `webSocket` | `SurfaceWebSocketFactory` | No | — | WebSocket implementation injection for tests or non-browser hosts. |
| `surface` | `Omit<CreatePlingSurfaceOptions, "app" \| "expose" \| "confirm" \| "session">` | No | — | Extra Surface options such as recordLimit, rateLimit, replay, audit, or custom settle. |

**Example 1 · Public demo with an explicit allowlist**

```ts
const gateway = pling.surfaceGateway({
  app: "orders",
  expose: ["orders.overview", "orders.update_note"],
  mode: "public-demo",
  gatewayUrl: "https://surface.example.com",
});
```

**Example 2 · Production BFF session**

```ts
const gateway = pling.surfaceGateway({
  app: "orders",
  expose: ["orders.overview", "orders.update_note"],
  mode: "bff",
  getPageSession: async () => {
    const response = await fetch("/api/surface/page-session", { method: "POST" });
    if (!response.ok) throw new Error("Surface session unavailable");
    return response.json();
  },
});
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


<a id="api-createsurfaceaccesspanel"></a>

### `createSurfaceAccessPanel`

Mounts the plain-DOM counterpart of the Vue access panel: connection state, pairing, a copyable Agent token, the active scope, and revocation.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
createSurfaceAccessPanel(gateway: VanillaSurfaceGateway, options?: SurfaceAccessPanelOptions): SurfaceAccessPanel
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `gateway` | `VanillaSurfaceGateway` | Yes | — | Controller returned by pling.surfaceGateway(). The panel renders its state but never creates capabilities or tokens by itself. |
| `title` | `string` | No | — | Panel title. Defaults to the localized External Agent label. |
| `ui` | `PlingUiController` | No | — | Optional UI controller for locale, theme, and shared class names. |
| `mount` | `Element` | No | — | Mount target. When omitted, the caller mounts the returned element. |

**Example 1 · Render the access panel**

```ts
const panel = createSurfaceAccessPanel(gateway, { mount: document.querySelector("#access") });

// On teardown:
panel.destroy();
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


## Page identity and continuity

Read page identity, share a runtime across frames, and inspect declared coverage.

| API | Kind | Reference |
| --- | --- | --- |
| [PageOptions](#api-pageoptions) | Type | [Reference](/reference/vanilla-jquery-adapter) |
| [PlingPage](#api-plingpage) | Interface | [Reference](/reference/continuity-and-projection) |
| [createPlingPage](#api-createplingpage) | Function | [Reference](/reference/continuity-and-projection) |
| [sharePlingPageWithFrame](#api-shareplingpagewithframe) | Function | [Reference](/reference/continuity-and-projection) |
| [plingPageFromParent](#api-plingpagefromparent) | Function | [Reference](/reference/continuity-and-projection) |
| [waitForPlingPageFromParent](#api-waitforplingpagefromparent) | Function | [Reference](/reference/continuity-and-projection) |
| [inspectCoverage](#api-inspectcoverage) | Method | [Reference](/reference/vanilla-jquery-adapter) |

<a id="api-pageoptions"></a>

### `PageOptions`

Controls automatic page identity, router integration, query allowlisting, hash handling, and title overrides.

**Imports**

`@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
interface PageOptions {
  enabled?: boolean;
  router?: PageRouterLike;
  queryKeys?: readonly string[];
  hash?: boolean;
  title?: () => string | undefined;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `enabled` | `boolean` | No | `true` | Enables page identity collection. createPling({ page: false }) is the shorthand for disabling it. |
| `router` | `PageRouterLike` | No | — | Router-like object that supplies currentRoute name, params, hash, and meta.title. Vanilla does not discover a router implicitly. |
| `queryKeys` | `readonly string[]` | No | `[]` | Allowlist of query parameters exposed to the model. Query parameters are hidden by default. |
| `hash` | `boolean` | No | `true` | Includes safe hash fragments. Hash values that resemble query strings are ignored. |
| `title` | `() => string \| undefined` | No | — | Title override or fallback. It takes precedence over route meta.title and document.title. |

**Example 1 · Expose route identity without tokens**

```ts
createPling({
  page: {
    queryKeys: ["tab"],
    router: { currentRoute },
  },
});
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


<a id="api-plingpage"></a>

### `PlingPage`

A page-level runtime shared by multiple framework islands or same-origin frames.

**Imports**

`@plingjs/dom` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
interface PlingPage {
  readonly registry: Registry;
  readonly scopes: ScopeController;
  readonly feedback: FeedbackCollector;
  destroy(): void;
}
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `registry` | `Registry` | No | — | Shared action, record, state, and feedback registry. |
| `scopes` | `ScopeController` | No | — | Shared region visibility and occlusion controller. |
| `feedback` | `FeedbackCollector` | No | — | Page-level feedback collector that observes the document once. |
| `destroy()` | `void` | No | — | Stops page observers and clears automatic scopes. Adapters should destroy their declarations first. |

**Example 1 · Share one page runtime**

```ts
const page = createPlingPage();
const vuePling = createPling({ shared: page });
const reactPling = createPling({ shared: page });
```

**Canonical reference**

[Open the corresponding reference](/reference/continuity-and-projection)


<a id="api-createplingpage"></a>

### `createPlingPage`

Creates the shared registry, scopes, and page identity that adapters can join with shared.

**Imports**

`@plingjs/dom` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
createPlingPage(options?: PlingPageOptions): PlingPage
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `options.registry` | `Registry` | No | — | Existing registry to share. A new registry is created when omitted. |
| `options.scopes` | `ScopeControllerOptions` | No | — | Visibility and hit-testing overrides for the shared page. |

**Example 1 · Create a mixed-framework page runtime**

```ts
const page = createPlingPage();

// Pass the same page to Vue, React, or Vanilla islands:
const pling = createPling({ shared: page, namespace: "orders" });
```

**Canonical reference**

[Open the corresponding reference](/reference/continuity-and-projection)


<a id="api-shareplingpagewithframe"></a>

### `sharePlingPageWithFrame`

Shares a page runtime with a same-origin iframe and returns a cleanup function.

**Imports**

`@plingjs/dom` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
sharePlingPageWithFrame(frame: HTMLIFrameElement, page: PlingPage): () => void
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `frame` | `HTMLIFrameElement` | Yes | — | Same-origin iframe that should receive the shared page runtime. |
| `page` | `PlingPage` | Yes | — | Runtime created by createPlingPage. |

**Example 1 · Share a runtime with a same-origin frame**

```ts
const page = createPlingPage();
const stop = sharePlingPageWithFrame(iframe, page);

// On teardown:
stop();
page.destroy();
```

**Canonical reference**

[Open the corresponding reference](/reference/continuity-and-projection)


<a id="api-plingpagefromparent"></a>

### `plingPageFromParent`

Reads a shared page runtime from the parent window when the current document is an embedded frame.

**Imports**

`@plingjs/dom` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
plingPageFromParent(win?: Window): PlingPage | undefined
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `win` | `Window` | No | `window` | Window whose parent should be checked. Defaults to the current window. |

**Example 1 · Read a shared page synchronously**

```ts
const page = plingPageFromParent();
if (page) createPling({ shared: page });
```

**Canonical reference**

[Open the corresponding reference](/reference/continuity-and-projection)


<a id="api-waitforplingpagefromparent"></a>

### `waitForPlingPageFromParent`

Waits for a parent frame to publish its page runtime.

**Imports**

`@plingjs/dom` · `@plingjs/vanilla`

**Signature**

```ts
// Vanilla JS
waitForPlingPageFromParent(options?: WaitForFramePageOptions): Promise<PlingPage>
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `options.window` | `Window` | No | `window` | Child window to listen on. Defaults to the current window. |
| `options.timeoutMs` | `number` | No | `5000` | Maximum wait. Zero waits indefinitely. Rejects when another positive timeout expires. |

**Example 1 · Wait for the parent runtime**

```ts
const page = await waitForPlingPageFromParent({ timeoutMs: 8000 });
createPling({ shared: page });
```

**Canonical reference**

[Open the corresponding reference](/reference/continuity-and-projection)


<a id="api-inspectcoverage"></a>

### `inspectCoverage`

Scans the mounted page for interactive controls that have no declaration. It reports; it never registers an action.

**Imports**

`@plingjs/vanilla` · `@plingjs/dom`

**Signature**

```ts
// Vanilla JS
pling.inspectCoverage(root?: Element | null): CoverageReport
```

**Parameters and options**

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `root` | `Element \| null` | No | — | Application root to scan. Vue uses its mount root; React and DOM callers may pass any root. |
| `return.total` | `number` | No | — | Recognized actionable controls in the root. |
| `return.declared` | `number` | No | — | Controls with a direct declaration. |
| `return.derived` | `number` | No | — | Controls produced by optional L1 derivation. |
| `return.grouped` | `number` | No | — | Controls covered by a declaration on an ancestor. Review these manually. |
| `return.missing` | `number` | No | — | Actionable controls with no declaration in their ancestry. |
| `return.coveragePercent` | `number \| null` | No | — | Covered controls divided by total; null when there are no controls. |
| `return.targets` | `CoverageTarget[]` | No | — | Grouped and missing controls with labels and nearby action ids. |

**Example 1 · Inspect Vanilla coverage**

```ts
const report = pling.inspectCoverage(document.querySelector("main"));
console.log(report.coveragePercent, report.targets);
```

**Canonical reference**

[Open the corresponding reference](/reference/vanilla-jquery-adapter)


## Version and compatibility

| Package | Version | Peer dependencies |
| --- | --- | --- |
| `@plingjs/vue` | `0.1.0-alpha.5` | `vue ^3` |
| `@plingjs/react` | `0.1.0-alpha.5` | `react >=16.3` |
| `@plingjs/vue2` | `0.1.0-alpha.5` | `vue ^2.7.0` |
| `@plingjs/vanilla` | `0.1.0-alpha.5` | — |

| Item | Value |
| --- | --- |
| Introduced | `0.1.0-alpha.2` |
| Stability | Pre-1.0 alpha; a minor release may change the API |

## Machine-readable copy

- [JSON for this page](/api-index/vanilla.json)
- [API overview JSON](/api-index.json)
