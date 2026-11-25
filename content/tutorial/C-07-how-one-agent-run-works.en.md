---
id: C-07
title: "How one agent run works"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# How one agent run works

An agent run is a bounded loop. Before each model request, Pling reads the current declared page view and builds the request. The model may answer or propose a tool call. A proposed call goes through the page executor; its result is returned to the model before the next turn.

## The run at a glance

```text
user message
    │
    ▼
current page snapshot ──▶ context + exposed tool schemas
    │
    ▼
model response ──▶ final text: finish
    │
    └─ tool call ──▶ parse → resolve token → validate → approval* → availability
                                → handler or human handoff → observe callback → expect
                                                                      → settled snapshot + diff
                                                                      → tool result → next request

* A handoff step skips a second approval for that same step.
```

The model does not receive a live DOM handle. It sees the bounded page representation and the tools declared for that request. After execution, the next model request is built from the then-current page state.

## What happens in one turn

1. The session accepts a user message or a controlled resume instruction.
2. The runtime reads the current page snapshot: active scopes, records, state, feedback, and exposed or unavailable actions.
3. It builds the model context and tool schemas from that snapshot.
4. The model returns text, tool calls, or both.
5. For each tool call, the executor finds the declared action, parses the JSON arguments, resolves known sensitive-value tokens, and validates the resolved arguments.
6. A normal action applies its confirmation policy. A handoff action skips confirmation for that same step because the person will perform it. The executor then checks target visibility and availability.
7. The declared handler runs, or the runtime waits for the person to complete the handoff. The runtime calls the post-action `observe` hook, waits for a declared `expect` condition, lets the page settle, then builds the after snapshot and diff for the structured result.
8. Tool results are appended in protocol order. The next request gets a fresh page snapshot. A final answer ends the run; configured limits also stop it.

The order is deliberate in the current implementation: argument parsing, token resolution, and validation happen before confirmation; confirmation is evaluated before visibility and availability. An approval is permission to attempt the declared invocation; it is not evidence that the target was available or the operation succeeded. The `observe` hook is an application callback after the action; it is not the final snapshot or diff. The executor never searches the DOM for a substitute when an action is missing.

## What the model does not decide

The model selects a declared action id and proposes arguments. The runtime validates arguments, enforces confirmation, checks availability, and verifies declared postconditions. The backend must still enforce identity, resource access, and business rules.

An unavailable or missing action becomes a structured result for the model to interpret. Pling does not silently replace it with a generic click. A tool call is a proposal; only the executor and the application's own handler can produce the business effect.

## Budgets and termination

Runs have finite limits. The default maximum is 10 model turns; the application can configure a smaller or larger limit for its use case. Context size, output size, retries, and repeated-call protections have separate controls. A demo may use a higher turn limit, but production should keep an intentional bound.

If the requested state has been reached and verified, the agent can finish without another tool call. If a call fails, the result describes what the runtime knows; it does not necessarily prove that the page had no side effect. Inspect the current state before retrying an operation that may have been applied.

## Inspect a run

In development, enable request tracing and review each request and result in order: the page snapshot, the tools exposed, the model response, and the executor result. The key debugging question is: “What could the model see and call at that moment?” The final answer alone cannot show whether the page supplied enough context or whether an action was verified.

Continue with [Execution lifecycle](/concepts/execution-lifecycle) and [Diagnostics and observability](/concepts/diagnostics-and-observability).
