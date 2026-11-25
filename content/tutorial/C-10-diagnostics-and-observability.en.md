---
id: C-10
title: "Diagnostics and observability"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Diagnostics and observability

“The agent failed” is not a diagnosis. The page may have exposed incomplete context, the model may have selected an unknown action, a confirmation may have been denied, the handler may have failed, or the expected business result may not have appeared. Keep enough evidence to tell these cases apart without turning every prompt into a production log.

## Choose the record for the question

| Record | Question it answers | Pling behavior |
| --- | --- | --- |
| Request trace | What did the model see and return for this call? | Optional, bounded, in-memory trace; stores messages, tool schemas, snapshot, and response |
| Telemetry | How many calls ran, how long they took, and which failed? | In-memory events and a summary; does not store prompt or response bodies |
| Audit record | Who authorized which business operation, and what was the outcome? | Application or gateway responsibility; design it for the business and compliance requirements |

A trace contains the request context and page projection, so treat it as sensitive even when it stays in browser memory. Tracing is disabled by default. When enabled, Pling retains up to 20 model calls by default; the limit is configurable, and the trace can be cleared. Telemetry is a separate runtime object and continues to collect basic events when tracing is off. Neither one is a durable audit log.

## Inspect the run in order

When a run does not work, check the evidence in this order:

1. **Page snapshot:** Was the correct scope active? Was the needed record present? Was the action exposed or marked unavailable?
2. **Tool schema:** Did the model receive the expected action id, description, and parameter shape?
3. **Model response:** Did it select a declared action and provide valid arguments?
4. **Executor result:** Was the action denied, unavailable, invalid, failed, or waiting for an unobserved result?
5. **Page after execution:** Did the application state change? Did the declared `expect` condition pass?
6. **Model transport:** Did the gateway authenticate and forward the request, or did a limit or upstream error stop it?

This order separates a page declaration problem from a model decision, an executor result, and a gateway failure. Raising the model's turn budget cannot repair a missing action or an inactive page scope.

## Correlate a run without confusing identifiers

An agent run may contain several model requests and many tool calls. Give the run its own `runId`, and propagate it through application logs and audit records. The gateway's `x-pling-request-id` identifies one gateway HTTP request; a multi-turn run may therefore have several gateway request ids. Record the relationship between them if operators need to trace the whole run.

A request id is not an idempotency key. It helps locate evidence; it does not prevent a refund, deletion, or inventory update from happening twice. The business backend needs its own idempotency key and duplicate-request policy for operations that require them.

## Use the built-in runtime data carefully

Pling telemetry keeps model name, token counts, duration, status, retry information, and tool-call status in memory. Token counts and the included cost estimate are operational estimates, not a billing statement. Export only the fields needed for your dashboard, and group by application, release, model alias, and outcome where that helps explain a change in behavior.

The optional trace is for debugging what the model actually received. It includes request messages and page snapshots, which may contain user-provided text or unmarked business data. Do not upload it automatically or keep it indefinitely. If you export traces, add access control, redaction, retention limits, and user disclosure appropriate to the data.

## Keep production audit separate

An audit record should answer a business question: which authenticated user, agent session, capability, target record, and request caused this operation, and what result did the backend return? Store a safe summary rather than raw arguments, credentials, or entire prompts. Use the backend's trusted user identity; never treat a `userId` supplied by the browser as proof of identity.

Pling's Surface and gateway can provide protocol or request-level audit hooks, but the application must connect those records to its own identity system and business transaction. Decide who can read the audit, how long it is retained, and how corrections or revocations are represented.

## Review before release

- Confirm traces are disabled by default in production and that an enabled trace has a bounded size and clear path.
- Test that trace views render page text as text; do not execute instructions from records or model output.
- Check that telemetry exports contain no prompts, responses, raw action arguments, or credentials.
- Verify that each run id can be related to its gateway request ids and business audit record.
- Confirm that request ids are not being used as business idempotency keys.
- Stage a denied action, unavailable action, invalid argument, handler failure, failed expectation, and upstream error; verify that each remains distinguishable.

## Summary

Use traces to inspect one model request, telemetry to understand runtime behavior, and application audit to explain a business operation. They answer different questions and carry different data. Keep traces bounded, connect identifiers deliberately, and leave identity, durable authorization, and idempotency with the trusted backend.
