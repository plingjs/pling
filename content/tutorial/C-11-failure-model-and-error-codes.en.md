---
id: C-11
title: Failure model and error codes
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Failure model and error codes

“The assistant did not do it” can describe several different failures: no model request was sent, the capability was outside the caller's scope, the action was unavailable, a person declined confirmation, the handler failed, or the action ran but the expected page state never appeared. Recovery depends on which boundary failed.

## Find the failing boundary

| Boundary | Examples | What to inspect first |
| --- | --- | --- |
| Configuration | `NOT_CONFIGURED`, `MODEL_BASE_URL_MISSING`, `MODEL_NAME_MISSING` | Model endpoint, model name, and whether the configured transport needs a key |
| Surface protocol | `INVALID_REQUEST`, `PROTOCOL_VERSION_UNSUPPORTED`, `CAPABILITY_NOT_EXPOSED`, `RATE_LIMITED`, `REPLAY_DETECTED` | Request shape, protocol version, verified session scope, current page exposure, and retry window |
| Action execution | `ACTION_NOT_FOUND`, `ACTION_UNAVAILABLE`, `PERMISSION_DENIED`, `INVALID_PARAMS`, `EXECUTION_FAILED`, `EXPECTATION_FAILED` | Current declaration, availability reason, field validation, handler result, and observed page state |
| Model or network | `LLM_FAILED`, timeout, retry exhaustion | Gateway health, request id, provider response class, and bounded retry policy |

Do not respond to every protocol failure by widening the allowlist. `CAPABILITY_NOT_EXPOSED` means the current page and session do not expose that capability; first verify that this is the intended user, page, and scope. `PROTOCOL_VERSION_UNSUPPORTED` needs a compatible client. `RATE_LIMITED` needs a wait. `REPLAY_DETECTED` needs a new request id, not a repeat of the old request.

## Protocol failure and action failure have different shapes

Surface uses `ok: false` for a request rejected at the protocol boundary. If the request reached an action, `ok` remains `true` and the action result may contain a structured error:

```ts
// The capability was not exposed to this session.
{ ok: false, error: { code: "CAPABILITY_NOT_EXPOSED", message: "..." } }

// The request reached the executor, which rejected the action.
{ ok: true, result: { error: { code: "PERMISSION_DENIED", message: "..." } } }
```

A client that checks only `ok` can report a denied action as successful. Inspect both the protocol envelope and the execution result.

## Recover from the observed state

- `NOT_CONFIGURED` or a readiness diagnostic: fix the named model setting before sending another request.
- `CAPABILITY_NOT_EXPOSED`: re-read the current description and verify the page allowlist and verified session scope. Change scope only if the user's authorized task requires it.
- `ACTION_UNAVAILABLE`: read the reason and satisfy the stated precondition; do not bypass the guard.
- `INVALID_PARAMS`: correct the field identified by the schema; do not resend the same arguments.
- `PERMISSION_DENIED`: stop that operation and use only a path permitted to the current user.
- `EXPECTATION_FAILED`: the action was sent, but the expected result was not observed. Re-read the page before deciding whether to continue; do not immediately repeat a write.
- `LLM_FAILED`: keep the request id, inspect the gateway and provider status, and retry only under a bounded policy.

## Keep the diagnostic evidence

The stable error `code`, its message, the current page snapshot, and the request or run id together form the recovery context. User-facing copy can be localized, but program logic should branch on stable codes rather than matching translated text.

The complete code table, defaults, and adapter differences live in [Error codes and diagnostics](/reference/error-codes-and-diagnostics).
