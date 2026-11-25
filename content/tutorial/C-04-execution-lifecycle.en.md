---
id: C-04
title: Execution lifecycle
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Execution lifecycle

A page button returning from its click handler does not mean the business operation succeeded. The handler may return after starting a request; the UI may update first and then be rejected by the server.

Pling's execution lifecycle validates a call, runs the operation declared by the page, observes the result, and returns a structured receipt. Read the receipt by distinguishing “the call did not start”, “the call was sent”, and “the result was verified”.

## What the receipt tells you

| Field | What it establishes | What it does not prove on its own |
| --- | --- | --- |
| `ok` | The execution path returned without an error | The business goal was achieved |
| `expect` | The developer's declared success condition was observed | Every state outside the page is correct |
| `changed` | Which visible parts of the page model changed | Data not exposed by the page stayed unchanged |
| `fidelity` | The reliability level of the execution path; returned only when not `high` | The backend committed the business change |
| `warning` | A successful receipt still needs interpretation | The operation necessarily failed |
| `data` | A bounded business result returned by a function action | That arbitrary-size or sensitive data may be returned |

A receipt records what the runtime could observe. It does not guarantee that the user's whole business goal is complete.

## Stages of one call

```text
action id and arguments
        │
        ▼
1. look up the declared action
2. parse and validate arguments
3. apply the confirmation policy
4. resolve the target and check availability
5. execute the page operation
6. wait for an optional success condition
7. let the page settle and compare snapshots
8. return a bounded receipt
```

The first four stages happen before a business write. Once the page handler runs, the operation may have side effects. Waiting and comparing snapshots do not undo or change the business result; they determine what evidence the receipt can include.

### Resolve the action and validate arguments

The runtime looks up the action in the current page registry. If it cannot find the id, it returns `ACTION_NOT_FOUND`. Model arguments are untrusted input: invalid JSON returns `INVALID_ARGS`; a missing required field, wrong type, or value outside its constraints returns `INVALID_PARAMS`. These failures mean the operation has not started.

If an argument references a protected page value, the runtime restores it before validation; the model still sees only the allowed reference.

### Apply the confirmation policy

The action declaration and risk policy determine whether the user must confirm. A denial, or an inability to complete a required confirmation safely, returns `PERMISSION_DENIED`. Confirmation is a runtime gate, not identity verification or a substitute for backend authorization.

A compound action requests confirmation at the highest risk it can resolve from its steps. If a later step proves riskier, the runtime asks again before that step. Human handoff is different: the user performs the step personally, so the lifecycle does not ask the user to approve their own action.

### Make the target usable

Before execution, the target must exist and be available. If it is outside the viewport and declares a reveal handler, the runtime scrolls it into view, waits for the page to settle, then checks again.

If the target remains unavailable, the runtime returns `ACTION_UNAVAILABLE` with a reason when possible: a disabled button, an unselected record, a closed dialog, or a missing business prerequisite. Revealing a target does not write business data, but happens after confirmation so the user approves the operation rather than incidental scrolling.

## Execution modes

Every call first checks the action and arguments. Business actions then pass the declared confirmation and availability checks; human handoff follows a user-completion path and does not ask the user to approve their own action. The execution modes are:

| Mode | What runs | What the receipt can contain |
| --- | --- | --- |
| Element action | The page handler bound to a button, input, menu, or other control | Execution result and observable changes |
| Function action | A page function without a dedicated DOM control | The same result, with bounded `data` when returned |
| Compound action | An ordered sequence of declared actions | One before/after diff and a step ledger |
| Human handoff | A request for the user to complete a step | Result after the user finishes or cancels; no simulated click |

Function results are bounded by length, depth, and array size. Element actions default to `high` fidelity. If the runtime resolves a single nested control automatically, it reports `auto`; if it relies on DOM simulation without verifying the business effect, it reports `low` and includes a warning.

## Verify the result after execution

### Success condition

An action can declare an `expect` condition that defines when its step counts as verified. The runtime waits for the condition; the default timeout is two seconds. If it becomes true, the receipt includes its description. If not, the runtime returns `EXPECTATION_FAILED`.

`EXPECTATION_FAILED` means the action was sent but the runtime did not observe the expected state. It does not prove that nothing happened: the page may still be processing or may not expose the actual result. Do not immediately repeat a write after a timeout; inspect the page or server record first.

### Page-change evidence

The runtime compares page identity, records, actions, state, and feedback before and after execution. `changed` can report added, removed, updated, or reordered records, as well as changes to actions, state, and feedback. If entries exceed the receipt limit, the result includes omission counts.

A successful write with no observed change receives a warning; this does not mean the business data was unchanged and does not turn the call into a failure. A read operation may only scroll or navigate, so an unchanged page model can be expected.

## Decide whether a failure can be retried

| Failure point | Common error | What is known |
| --- | --- | --- |
| Action lookup or argument validation | `ACTION_NOT_FOUND`, `INVALID_ARGS`, `INVALID_PARAMS` | The operation did not start |
| Confirmation denied | `PERMISSION_DENIED` | The operation did not start |
| Target or business condition unavailable | `ACTION_UNAVAILABLE` | The operation did not start; a page prerequisite may be needed |
| Page handler throws | `EXECUTION_FAILED` | Execution started; the result may be partial or unknown |
| Success condition times out | `EXPECTATION_FAILED` | The action was sent, but the expected result was not observed |
| A compound step fails | `STEP_FAILED` | Earlier steps may have taken effect; the ledger shows progress |
| Human handoff fails | `HANDOFF_CANCELLED`, `HANDOFF_TIMEOUT`, `HANDOFF_FAILED` | The human step did not finish successfully |

The failure position does not tell the runtime whether the business operation is safe to repeat. Operations should be idempotent, or use a server-side idempotency key, a stable operation id, or a read-before-retry check. The runtime reports known facts; the business system defines retry semantics.

## How compound actions resume

A compound action is one call to the model and one business task to the user. Its steps run in order, and each still passes action lookup, argument validation, availability, and confirmation checks. The operation returns one before/after diff and a step-by-step result.

If a step fails, the receipt uses `STEP_FAILED` and lists completed steps. A resumable flow returns a handle that continues from the failed step without replaying earlier creates or updates.

A compound action is not a database transaction. Changes committed by earlier steps are not rolled back when a later step fails; the resume handle only avoids repeating completed steps.

## What the lifecycle does not guarantee

- **Automatic rollback:** a write may have taken effect before a failure or timeout.
- **Automatic idempotency:** repeating an operation may create another record or submit twice.
- **Automatic retry:** the caller must account for the failure stage.
- **Server truth:** the snapshot only describes what the page exposes; the server may reject a write or change data the page cannot see.
- **DOM fallback:** an undeclared operation is not converted into a search for a similar button.
- **Identity or permission:** confirmation is not authentication, and page capabilities do not replace backend authorization.

Cancellation is not rollback either. The agent can abort a model request and stop later steps, but an operation that already entered its page handler may still finish.

## One deletion, step by step

A user asks to delete offscreen task `t9`. The page declares deletion as a dangerous action, requires confirmation, and expects the task to disappear from the list:

1. The runtime finds `remove@t9` and validates its arguments.
2. The user confirms. If they deny, the runtime returns `PERMISSION_DENIED` and the page is unchanged.
3. The runtime scrolls to `t9`, waits for the page to settle, and checks the target again.
4. The page runs its existing delete handler.
5. After the `expect` condition passes, the runtime compares snapshots and returns a receipt.

A simplified receipt looks like this:

```json
{
  "result": {
    "ok": true,
    "action": { "id": "remove@t9", "description": "Delete task" },
    "expect": "The task is no longer in the list",
    "changed": {
      "observed": true,
      "records": { "removed": ["t9"], "total": { "from": 12, "to": 11 } }
    }
  }
}
```

If the success condition times out, inspect the page or business data before trying again. If the handler throws, `EXECUTION_FAILED` means the execution path errored; this layer may not know whether the server already deleted the task.
