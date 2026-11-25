---
id: M-01
title: Why a capability layer
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Why a capability layer

Most business websites were built for people. Their buttons, forms, and menus assume that a person can infer what a control means, which record it affects, and whether the result is correct. An agent does not reliably know those things from a label or screenshot.

Consider the request: “Change the delivery note on SO-1002 to arrive by Friday.” The application already has an order form, validation, and a save handler. The gap is that the agent has no stable contract connecting the user's request to the right order, the allowed operation, and a verifiable outcome.

## What goes wrong with the current approaches

| Approach | What it uses | Where it fits | Trade-off to plan for |
| --- | --- | --- | --- |
| Browser automation | DOM, screenshots, selectors, clicks, and typing | A third-party page that cannot be changed | Page changes can break targeting; the agent may need repeated observation; a click alone does not prove the business result |
| Direct business API | Backend endpoints and structured parameters | Stable service integrations and focused queries | The integration must resolve records, apply user and tenant permissions, and preserve business workflow; a broad API can expose too much |
| App-specific agent tools | Custom functions such as `update_order_note` | A small set of well-defined workflows | Each tool can duplicate page logic; supporting another agent or page may mean another integration to maintain |
| Page capability layer | Business actions declared by the application and reused by clients | An application that wants to serve its in-page assistant and external agents | Developers must select what to expose and describe its target, inputs, availability, and result |

These approaches can work together. Use browser automation when the site owner cannot provide an integration. Use an API when the job is a stable service operation. Use a dedicated tool when a business workflow is intentionally owned by that service. A capability layer is useful when the application itself should define a reusable, page-aware boundary for agent actions.

## What the enterprise is trying to control

“Let the agent do the work” is not a sufficient requirement. The application owner needs to decide:

- which actions this user and agent may use;
- which record each action affects, without asking the user to supply an internal ID;
- which page facts may enter model context;
- when the person must confirm, provide information, or take over;
- how the application verifies that the intended business change happened.

Four engineering goals shape that decision:

| Goal | Practical question |
| --- | --- |
| Security | Can the application expose only the intended action and still check authorization on the backend? |
| Traceability | Can the application associate the caller, capability, target, and business outcome? |
| Reliable writes | Can the target be resolved and the result checked, while the backend protects against duplicate submissions? |
| Speed and cost | Can the agent receive a small, relevant context and avoid unnecessary model or UI round trips? |

No client-side layer can guarantee every action succeeds exactly once. Network timeouts, concurrent edits, and backend failures still need application-level handling.

## What a capability layer adds

A capability declaration makes four facts explicit:

1. **Action:** what business operation is available, and what inputs it accepts.
2. **Target:** which order, student, course, or other record the operation affects.
3. **Availability:** whether the current page state allows it to run and what must change if not.
4. **Result:** what the page or backend observed after the operation.

The model does not need the entire DOM or frontend store to answer a business question. The application chooses a bounded set of fields and actions that help with the current task. Smaller context can reduce irrelevant input; it is not a substitute for permissions or proof of success.

## How Pling applies the idea

Pling provides a page-side capability contract and runtime. Developers declare selected operations beside the existing page or business code. The in-page assistant and Agent Surface can use those declarations; calls return through Pling's execution path and the application's existing handlers. The backend remains the final authority for user access and data changes.

This is a complementary layer, not a universal replacement for browser automation or APIs. If an application has no stable page actions, cannot be changed, or already has a well-designed service workflow, a different integration may be simpler. Pling is most useful when the application owner wants to expose selected page capabilities to more than one agent client without duplicating the business behavior.

## Continue reading

[What Pling is, and is not](/about/mission/what-pling-is-and-is-not) explains the runtime, integration roles, and limits. To compare the page-internal and external-agent paths, see [What is Agent Surface](/surface/).
