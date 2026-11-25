---
id: SITE-02
title: "Start here"
description: "See how Pling lets an application expose business capabilities to agents while keeping control in the application."
status: drafted
release: 0.1
prereq: ""
locale: en
---

# Let agents use application capabilities instead of guessing how to click a page

“Change the delivery note on SO-1002 to arrive by Friday.” The agent must find the right order, understand what the current page allows, make the change, and check the result. Traditional applications already have forms, validation, and business logic, but those details are rarely available to an agent as a stable, clear contract.

Pling lets application developers declare the business operations they choose to expose and the context needed to use them. Calls still follow the application's existing execution path; the backend remains responsible for final authorization and data changes.

## Why page observation alone is not enough

Browser automation can inspect the DOM or screenshots and operate controls, which is useful for third-party sites that cannot be changed. Direct API calls fit stable service integrations. Custom agent tools can constrain a specific workflow. Each has a place, and each leaves application owners with questions about target selection, user permissions, confirmation, result verification, and duplicated integrations across agents.

Enterprises need to expose the business capabilities they approve while retaining control over who can use them, in which page and session, and on which records. See [Why a capability layer](/about/mission/why-a-capability-layer) for the trade-offs.

## How Pling fits an existing application

Developers declare operations, targets, and necessary fields beside the existing page or business code. Pling assembles bounded context from the current page, checks whether an action is available, and returns the call to the application for execution. The application does not need to send its entire database, frontend store, or every control to a model.

```text
Existing page and business logic
        └─ declares selected capabilities
                         ↓
In-page assistant or external agent
        ↓ proposes a call
Pling: checks the capability, input, and page state
        ↓
Existing application handler and backend authorization
        ↓
Result returned to the agent and user
```

The integration aims to reuse existing forms, event handlers, and backend requests. An agent can work through the page when it needs to locate or fill a control. A narrow function action may be better for a lookup or a multi-step business operation. The application developer chooses the right path.

## Who uses Pling

| User | What they need | The path Pling provides |
| --- | --- | --- |
| Application developer | Make action meaning clear without rewriting existing business code | Declare actions, targets, and context beside existing handlers |
| Business user | Complete a task without knowing every menu or parameter | State a goal in ordinary language, provide missing details, locate fields, confirm, or take over |
| Enterprise or platform team | Limit agent access and trace business operations | Combine page exposure, user sessions, backend authorization, and the enterprise audit system |

Pling does not create an enterprise permission system or audit database for you. The application backend must still verify the current user, tenant, and business rules. If persistent audit records are required, the application must store them in its own audit system.

## Choose an entry point

| Entry point | Use it when | Who provides the model |
| --- | --- | --- |
| In-page assistant | Users describe tasks inside the application | The application chooses a model; a production model gateway can keep provider credentials on the server |
| Agent Surface | Users want an external agent such as Codex or Claude to operate the open page | The external agent host usually uses its own model; the Surface gateway provides a scoped connection and does not proxy model requests |

Both entry points can use the same page capability declarations. See [What Pling is](/about/mission/what-pling-is-and-is-not) and [Agent Surface](/surface/) for their responsibilities and integration boundaries.

## Start with a real page

- [Course workspace example](/examples/course-workspace-vue3): see an in-page assistant guide a user through an existing course form.
- [Vue 3 quick start](/vue/quick-start-add-pling-to-a-vue-app): add the first capability to a runnable Todo page.
- [All live examples](/examples/): browse by framework and business workflow.
- [React integration](/react/quick-start-add-pling-to-a-react-app) · [Vanilla JS integration](/vanilla/quick-start-add-pling-to-a-vanilla-page) · [Vue 2 integration](/vue2/).

If you are evaluating Pling, start with [Why a capability layer](/about/mission/why-a-capability-layer). If you are ready to code, go straight to the quick start for your framework.
