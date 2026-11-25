---
id: C-02
title: The page capability model
locale: en
source_locale: en
translation_status: source
status: drafted
---

# The page capability model

To complete a page task, an agent needs to know four things: what the page can do, which business object is the target, where the operation belongs, and what the current situation is. Pling represents these as **actions, records, regions, and state**.

## Four kinds of information

| Information | Question answered | Can it directly change business data? |
| --- | --- | --- |
| Action | What operation can the page perform? | Yes, through the page's declared execution path |
| Record | Which business object does the operation target? | No; it provides identity and necessary fields |
| Region | Which part of the page contains the object or operation? | No; it explains page structure and scope |
| State | Which current facts help interpret the task? | No; it is read-only |

Only actions write. Records, regions, and state help the agent choose the right operation and target; seeing data does not create permission to change it.

## Actions: what the page can do

An action describes a business operation such as adding, completing, or deleting a task. It should have a stable business id and explain its purpose, inputs, target, current availability, and risk requirements. A screen position such as “click the third button” is not a business meaning.

An action may be bound to a button, input, or menu, or implemented by a page function. Repeated row operations can share one action and use a record id to select the target; a list of one hundred tasks does not need one hundred action definitions.

A declared action is not always available. The page can report a missing prerequisite. Whether the user or backend is authorized is checked separately.

## Records: which object an operation targets

A record is a business object such as an order, course, or task, not its current row number. Sorting, filtering, or rendering again does not change its identity. The application should give records stable internal references; the user can identify one by a name or other familiar label, while the agent resolves it through the information the page has exposed. Neither should rely on “the second row” or a CSS selector as identity.

Expose only fields needed for the task. To check order status, the model does not need internal database fields, audit history, or credentials. A long list can retain ids for more records while returning full fields for only a subset; the runtime resolves the target again before execution.

Seeing a record means only that the exposed information is readable. Without a declared write action, the agent cannot change it.

## Regions: where an operation belongs

A region gives a group of page actions and records a business location, such as “Course list”, “Course details”, or “Edit dialog”. It is not a CSS container or coordinate.

Regions help distinguish operations with the same label. A page might have two “Confirm” buttons, one in a payment dialog and one in an address form. The model can use the region path to choose the intended control. A region can also report whether content is collapsed, how many items are visible, and whether more can be revealed or reached by scrolling.

Regions explain the page and current visible scope; they do not grant permission.

## State: what is happening on the page

State is a read-only view of current page facts, such as the active filter, selection, page number, result total, or whether a form is open. Use business-readable names such as `filter: "open"`; do not send the entire frontend state store to the model.

Bound the fields, length, and depth of state views. Sensitive values can be omitted or replaced with references. The agent cannot write state directly. To change a filter or selection, it must call a declared page action so validation and business logic still run.

## How the four parts work together

Here is a simplified view of a Todo page:

```text
Page: Todos
Region: Todo list
Records: t1 “Buy milk”, t2 “Write the report”
Actions: toggle(record), remove(record)
State: filter = open, 2 shown, 12 total
```

When the user says “Mark Buy milk as done”, the agent identifies `t1` from its record label and calls `toggle` with that record. If `t1` is outside the viewport, the runtime resolves it by stable id; it does not treat “first row” as identity. When the user says “Show only open tasks”, the agent calls a filter action and checks the new filter in the next state view.

## Rules to preserve

- Use stable business ids, not DOM ids, random render keys, or row numbers.
- Only actions change state; records, regions, and state describe it.
- Distinguish an absent operation from one that is temporarily unavailable, and include the reason when it is unavailable.
- Expose only task-relevant information. If an omission affects the next decision, say what else exists.
- If the page did not declare a write operation, the runtime must not invent one from a record, state, or selector.
- A declaration says what the page exposes; it does not replace user identity, backend authorization, or business validation.

## Continue reading

[What the agent can see](/concepts/what-the-agent-can-see) shows how these elements enter a model request. [Execution lifecycle](/concepts/execution-lifecycle) follows an action through validation, execution, and its result.
