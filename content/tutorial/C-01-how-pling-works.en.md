---
id: C-01
title: How Pling works
locale: en
source_locale: en
translation_status: source
status: drafted
---

# How Pling works

A business page already knows how to save an order, validate a form, and ask its backend to update data. An agent needs a clear way to discover the operations the application has chosen to expose, understand when they are available, and check what happened after a call.

Pling connects those existing page operations to an agent runtime. This chapter explains the shared execution model; the framework-specific setup belongs in each framework's learning path.

## The application keeps its business behavior

| Part | Required | Responsibility |
| --- | --- | --- |
| Application page | Yes | Owns business state, validation, event handlers, and page requests |
| Pling adapter | Yes | Connects the page's declarations and lifecycle to the shared runtime |
| Page runtime | Yes | Builds the current capability view, checks calls, resolves targets, dispatches operations, and reports observations |
| In-page assistant | Optional | Presents a chat entry point and asks a configured model to choose page operations |
| Agent Surface | Optional | Projects selected page capabilities to an external agent |
| Business backend | Yes for persisted data | Rechecks user and business authorization, then commits data changes |

```text
Application page declares selected capabilities
                    ↓
             Pling page runtime
              ↙             ↘
   In-page assistant       Agent Surface
       ↕ model             ↕ external agent
              ↘             ↙
       Existing page handlers and backend
```

The model and any model gateway are services around this path. The application chooses the model and decides how to protect provider credentials. `@plingjs/server` is an optional Node implementation for that gateway; it is not required by the page runtime.

## The agent receives a bounded business view

The runtime combines the page's declarations with current facts that the application has chosen to expose. An order detail page might provide:

```text
Page: Order details
Record: SO-1002, status pending
Action: update delivery note (input: note text)
Region: Order information
State: current filters and edit status
```

This view describes business objects and operations. It is not the DOM tree, a screenshot, CSS coordinates, or an unrestricted application store. A long list can keep stable references to many records while exposing only the fields relevant to the current task. See [What the agent can see](/concepts/what-the-agent-can-see) for projection and context limits.

## One call from request to result

Suppose a user asks to change an order's delivery note. The interaction follows this path:

1. The agent receives the exposed page view and selects a declared note-update operation.
2. Pling checks the operation, input, target, availability, and confirmation requirement.
3. If confirmation is required, the call waits for the person to decide.
4. The page runs its existing handler or control path, including its validation and request logic.
5. The page and backend return observable results. Pling reports success, failure, or an outcome that could not be verified, then refreshes the page view as needed.

The agent proposes an operation; Pling checks and dispatches it; the application performs the business behavior; the backend remains the authority for access and persisted data. A model's natural-language reply is not proof that a change succeeded.

## Integration adds a declaration, not a second business implementation

If a page already has a control for saving a delivery note, the developer can describe that control's business purpose, inputs, target, and risk so the agent can use it. The existing click handler, validation, and backend request continue to run. For an operation without a suitable control, the page can declare an action that calls an existing application function.

Pling does not inspect event-handler source code or copy the business function. The application author decides which operations and facts to expose. For actual integration syntax, choose your framework from [Start here](/start/).

## In-page and external agents can share page capabilities

An in-page assistant reads declarations from the page runtime. An external agent receives a bounded projection through Agent Surface. Both can use the same declared operation and page execution path; the entry point and transport differ.

An application may choose either entry point or use both. It does not need to implement the same business operation twice just to support more than one agent client.

## What Pling does not replace

- **Model reasoning:** the application chooses a model; the model interprets the request and proposes the next operation.
- **Business authorization:** the backend verifies the user, tenant, resource, and current business rules.
- **Audit storage:** the application decides how to retain identity, call, and result records.
- **Browser automation:** an unmodifiable third-party page may still require CDP or another automation tool.

Pling constrains calls made through its declared page runtime. It does not claim to stop an agent with browser-level access from bypassing that contract.

## Continue reading

[The page capability model](/concepts/the-page-capability-model) explains actions, records, regions, and state. [What the agent can see](/concepts/what-the-agent-can-see) shows how the page view is assembled for a model request.
