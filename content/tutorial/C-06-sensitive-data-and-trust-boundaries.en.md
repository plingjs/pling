---
id: C-06
title: Sensitive data and trust boundaries
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Sensitive data and trust boundaries

Pling does not infer which page fields are personal or confidential. The application must choose what to expose and how to represent it. This chapter follows a value from the page to a model request, an action, the assistant UI, and local continuity storage.

## Keep five boundaries separate

| Boundary | Question | Pling or application responsibility |
| --- | --- | --- |
| Page runtime | Which declared values can Pling read? | The application chooses records and state views |
| Model request | Which representation leaves the browser? | Sensitivity markers shape declared values; prompts and tool results are also outbound data |
| Assistant UI | What does the person see in chat and activity? | `revealSensitive` controls whether known tokens are restored for display |
| Local storage | What remains for continuity? | Pling redacts known values in its continuity snapshot; it does not clean unrelated app storage |
| Backend | Is the business operation allowed? | The server authenticates the user and authorizes the resource and operation |

“The model did not receive the phone number” does not mean the browser never read it, the value is absent from every local store, or the backend will reject an unauthorized request. Those are separate properties.

## Mark sensitive values where they enter the page view

Wrap a field when building a record or state view. The field name remains available to the model; the marker controls the value sent in the page observation.

```ts
import { sensitive } from "@plingjs/core";

fields: {
  customer: order.customer,
  phone: sensitive(order.phone, "token"),
  identityNumber: sensitive(order.identityNumber, "masked"),
  privateNote: sensitive(order.privateNote),
}
```

| Mode | Model receives | Can an action use the original value? | Use it when |
| --- | --- | --- | --- |
| `hidden` (default) | `[hidden]` | No | The agent only needs to know that a value exists |
| `masked` | A partial display, such as `138****1234` | No | The agent needs a visual cross-check, such as a suffix |
| `hint` | A type hint, such as `[mobile number]` | No | The agent needs the value's category, not its shape |
| `token` | A runtime reference, such as <code v-pre>{{p:1w9el7a}}</code> | Yes for string values: pass the reference unchanged to a declared action | The action needs the original string, but the model does not |

Use the least revealing mode that still lets the task work. The current token resolver restores strings. Numbers and objects are converted to strings, so do not use a token when an action requires the original number or object type. Instead, pass a non-sensitive lookup key and resolve the value inside the page's declared handler, or define an explicit typed conversion there. `token` is not a general-purpose secret store.

Unmarked fields are ordinary page data. Size limits may truncate them, but Pling does not detect personal information, redact it by field name, or treat a field as sensitive because it looks like a phone number.

## Follow a token through one action

The page runtime creates a reference when it builds the observation. The model can return that reference as an action argument, without receiving the underlying value.

1. A record or state view marks the value with `sensitive(value, "token")`.
2. The model request contains the field name and its token, not its value.
3. The model returns that token unchanged in a declared action's arguments.
4. Before validation and confirmation, the runtime rejects unknown tokens and resolves known tokens from its in-memory vault.
5. The declared handler receives the original string. Custom confirmation and human-handoff handlers can also receive resolved arguments; treat those arguments as sensitive and do not log or display them without masking. Before the next model request, Pling redacts known string literals from supported paths.
6. The server still applies its own authentication, authorization, and business rules.

The same value maps to the same reference within one registry. The mapping lives in that runtime's memory; after a reload, the old reference cannot be resolved by the new registry. Treat the reference as runtime-local, not as an identifier to save or send to another service.

The token is not encryption, a cryptographic proof, or permission to access the record. Its only purpose is to let the current page runtime resolve a value for a declared action. A fabricated or stale token fails argument validation rather than being guessed.

## Keep the model, UI, and confirmation paths separate

The assistant UI can restore a known token to its original value for the person. `revealSensitive` is on by default; set it to `false` when chat and activity must keep showing references. This changes display only. The page itself and the browser environment may still expose the original value.

The runtime resolves token arguments before calling the confirmation gate. A custom confirmation handler therefore may receive real values in `ConfirmRequest.args`. Do not write those arguments to logs or display them without an explicit masking policy. The built-in confirmation UI focuses on the action description; include the business consequence and relevant target in that description.

Known string values are also redacted on supported outbound paths, including model-facing tool results, feedback, user input, and Pling continuity snapshots. The current text-redaction table registers strings with at least two non-whitespace characters; numeric and structured values are not added to it. Do not return a raw secret from a handler and assume the text pass will remove it. This is exact-literal replacement, not general data-loss prevention: it cannot identify a value that was never registered or a transformed value such as a partial number, a reformatted date, or text assembled from multiple pieces. Unrelated application storage and application logs remain the application's responsibility.

## Understand the limits

- **The model provider receives the request.** Pling controls the payload it sends, not the provider's retention or logging policy. A gateway's debug logs and third-party telemetry are separate paths to review.
- **Page data is not instruction authority.** Text from records, imports, or user-generated content may contain prompt injection. Treat it as data, and keep actions narrow and permission-checked.
- **Credentials belong to their owning boundary.** Do not expose cookies, authorization headers, backend secrets, or model-provider keys in records, descriptions, or browser code. A server-side gateway can keep the provider key off the page; it does not make page data trustworthy.
- **The browser is not a confidential execution environment.** The person using the browser, its extensions, developer tools, remote debugging, or a compromised device may access values available to the page.
- **Approval is not backend authorization.** A user clicking “Allow” does not prove identity, role, or resource access. Enforce those checks on the server.
- **Tokens are references, not anonymization.** The model may still use a token to invoke any declared action that accepts it, subject to that action's confirmation and the backend's authorization.

## Review a page before using sensitive data

1. List fields that identify people, reveal financial or health details, expose internal decisions, or act as credentials.
2. For each field, decide whether the agent needs the original value, a partial form, a type hint, or only the field's existence.
3. Mark values explicitly. Use `token` only when a declared action must receive the original value.
4. Check action descriptions, confirmation and handoff handlers, errors, audit logs, analytics, and continuity storage for raw values.
5. Test the actual model request body and the action arguments. Do not rely only on what appears in the chat panel.
6. Verify that a stale token fails, the server still checks authorization, and unrelated application storage follows its own retention policy.

## Summary

Sensitivity markers control the representation of declared page values sent to the model. A token lets the current runtime pass a value to a declared action while keeping the value out of model context. UI display, local storage, confirmation handlers, provider retention, and backend authorization each have their own boundary and must be reviewed separately.
