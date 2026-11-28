---
id: M-02
title: What Pling is, and is not
locale: en
source_locale: en
translation_status: source
status: drafted
---

# What Pling is, and is not

**Pling is a capability layer for web applications.** It lets an application describe selected business operations in a form that an agent can discover and use. Those operations still run through the application's page and existing business logic.

The integration principle is simple: declare the smallest useful boundary around the application behavior that already exists. Keep business rules and data ownership where they are; make the action, its target, and its current conditions understandable to the agent.

## How a request moves through Pling

Suppose a user asks an agent to change an order note. The application provides the relevant page facts and declared actions. The model proposes a call; Pling checks it against the current declaration and page state; the page runs its existing handler; then the runtime reports what it could observe.

```text
User request
    ↓
Model chooses from declared actions
    ↓
Pling checks action, inputs, target, availability, and confirmation
    ↓
Application runs its existing page logic
    ↓
Backend rechecks authority and commits the business change
    ↓
Pling returns the observed result to the agent
```

The model proposes an action; it does not grant itself permission. Pling applies the page contract; it does not decide the business rule. The application handler and backend remain responsible for their existing validation and data changes.

## The pieces and who owns them

| Piece | Responsibility | Owner |
| --- | --- | --- |
| Page declarations and adapter | Describe actions, targets, and bounded context; connect them to page behavior | Pling runtime plus application code |
| In-page assistant | Provide a chat entry point and connect to a model | Optional; configured by the application |
| Agent Surface | Expose selected page capabilities to an external agent | Optional; configured by the application |
| Model gateway | Keep provider credentials server-side and apply model request policy | Application; Pling provides a Node reference package |
| Business backend | Verify identity, tenant, resource access, and commit data | Application |

The in-page assistant and Agent Surface are different ways to reach the page capabilities. They can share declarations and business handlers; neither requires the application to adopt the other.

## Choose an execution path for each operation

One application can combine page controls and business functions. Choose a path for each operation; you do not have to turn every task into an API or make the agent click through the UI for every query.

| Operation | Declaration | Where it executes | When it fits |
| --- | --- | --- | --- |
| Use an existing control | Declare `v-tool` and `v-record` on a button, input, or row | The original page control and event handler | Preserve page validation and component behavior, or let the user see the interaction |
| Query business data | Register a narrow read action such as `useAgentTool` | An existing application query or BFF | The user needs an answer without navigating; accept a name or phone number instead of an internal ID |
| Run a multi-step task | Register `pling.task.goal()` or `pling.task.define()` and refer to page actions | The agent invokes declared page actions to meet the goal | Collect multiple fields, resolve ambiguity, continue across regions, or verify after saving |

A query action is not a generic `fetch`. Define its inputs, returned fields, and failure cases; the backend must still authorize the current signed-in user. For example, a student lookup can accept a name, resolve the stable ID inside the application, and return masked candidates when names match. The model result should not contain a database row or the entire store. See the [Vue quick start](/vue/quick-start-add-pling-to-a-vue-app) and the [Bingcao workspace example](/examples/bingcao-merchant-workflows-vue3) for working implementations.

This is the query action used by the Bingcao example. `props.api.getStudentCards()` looks up a student by name or phone inside the application; the action returns only fields needed to answer the question:

```ts
useAgentTool({
  id: "merchant.get_student_cards",
  label: "Look up membership cards",
  desc: "Find cards by student name or phone; confirm identity if names match.",
  kind: "read",
  params: [{ name: "query", label: "Student name or phone", minLength: 2, maxLength: 80 }],
  run: async ({ query }) => {
    const result = await props.api.getStudentCards(String(query));
    if (result.kind === "none") {
      return { found: false, message: "No student found. Check the name or phone number." };
    }
    if (result.kind === "many") {
      return {
        found: false,
        needsClarification: true,
        candidates: result.candidates.map(({ name, phone }) => ({ name, phone })),
      };
    }
    return {
      found: true,
      student: { name: result.student.name, phone: result.student.phone },
      cards: result.cards.map(({ name, remaining, balance, expiresOn, status }) => ({
        name, remaining, balance, expiresOn, status,
      })),
    };
  },
});
```

These three branches are part of the business contract: do not guess when there is no match; return only names and masked phone numbers when the name is ambiguous so the user can choose; return a card summary for one match. The application uses the stable `studentId` to resolve the record, then omits it from the action result. In production, the server must still authorize the signed-in user and studio and restrict returned fields; a page declaration does not replace backend authorization.

A task declaration is not a second executor. It describes the goal, boundaries, and completion condition; declared actions and the application backend still perform writes. If a form is already clear, declaring its controls is usually enough. Add a task layer only when the workflow needs it.

## What changes for each user

- **Developers** add declarations near existing controls or business functions, then choose which fields and actions to expose. The form, business handler, and backend API can remain in place.
- **Business users** describe what they want in ordinary language. The assistant can ask for missing details, guide them to a field, request confirmation, or hand control back when a person needs to act.
- **Enterprise teams** decide which routes and actions to expose, and connect identity, backend authorization, and audit retention to their own systems.

This approach aims to reduce duplicated integration work, not eliminate engineering. Developers still need to choose stable targets, provide the right context, and verify the business flow.

## What Pling does not do

- It does not provide model reasoning. The application selects the model; the model proposes the next action.
- It does not replace backend authorization. The backend must verify the current user, tenant, record, and business state.
- It does not promise that every call succeeds. Network failures, model mistakes, concurrent edits, and business conflicts remain possible.
- It does not automatically record a complete audit trail. Pling can expose structured call and result metadata; the application decides where and how to persist it.
- It does not prevent an agent with browser-level access from bypassing the declared path. It governs calls that go through Pling.

## Choose the path that matches your product

Use the **in-page assistant** when users should ask for help inside the application. The app chooses a model and, in production, usually routes requests through its own model gateway.

Use **Agent Surface** when users should connect an external agent to a page they have open. The external agent usually uses its own model; the Surface gateway carries scoped page requests and does not proxy model traffic.

Start with a [Vue 3 quick start](/vue/quick-start-add-pling-to-a-vue-app), [React quick start](/react/quick-start-add-pling-to-a-react-app), or [Vanilla JavaScript quick start](/vanilla/quick-start-add-pling-to-a-vanilla-page). For the external-agent boundary, read [What is Agent Surface](/surface/).
