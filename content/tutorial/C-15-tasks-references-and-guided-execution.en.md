---
id: C-15
title: "Tasks, references, and guided execution"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Tasks, references, and guided execution

An empty chat box asks the person to learn how to prompt. The application has not told them what it can do. That is a poor starting point for a booking desk, a back office or a support queue.

People usually know the outcome they want. They do not know the prompt, the action id, or the database key behind a customer record. A task definition records the outcome, constraints and completion criteria. A task run holds its current values and progress. The assistant then decides whether to answer, ask, execute, or wait for a person.

## Decide whether the task layer is needed

A short form usually does not need it. Declare the page's existing actions and useful records; the assistant can then interpret a request, operate real controls and verify the result. That is the smallest integration and stays close to existing business code. The declaration syntax depends on the adapter; this shared concept does not prescribe a framework API.

The task layer solves a different set of problems:

- the flow crosses routes in one mounted application runtime and must retain progress;
- the job continues after a dialog closes or a route changes;
- the task needs a fixed entrance that can be started repeatedly;
- several steps share one working memory;
- an external agent needs a business playbook that names the exposed operations.

Add task declarations only when one of these applies.

| Situation | Recommended path |
| --- | --- |
| One page, stable fields, one save path | Page actions and records |
| The outcome must survive a closed dialog | Add one `pling.task.goal()` |
| The job crosses routes in one SPA runtime and needs cancel/complete | `pling.task.goal()` in a component that stays mounted |
| An external agent needs a business playbook | Describe it separately with Surface `tasks` |
| Fields need validation, lookup or a fixed sequence | Advanced `TaskDefinition` + `TaskController` |

The table is ordered by integration cost. If page actions can express the job, do not add a task definition.

## A goal answers what the page cannot

Page actions explain what a button does and what an input accepts. They cannot explain whether the job still counts after the dialog closes.

A goal contains only:

```ts
const disposeGoal = pling.task.goal({
  id: "course.create",
  title: "Create a course",
  goal: "Create a course in the course workspace and read the catalogue back to confirm the new course is first.",
  constraints: [
    "The page's actions are the only way to operate it; do not invent a second form.",
    "The person must upload the cover.",
  ],
  successCriteria: [
    "The new course appears first in the catalogue",
    "Name, teacher, eligible cards and cover match what the person confirmed",
  ],
});
```

There is no field table, no step array and no execution callback. Fields come from the real page; execution goes through real actions.

A goal solves four things:

1. **Continuity**: after an explicit start, the goal stays active when the dialog or region disappears.
2. **Availability**: `route` and `scope` decide where it can be started.
3. **Lifecycle**: a person can cancel; the model can mark it complete when success criteria hold.
4. **External description**: Surface can describe the related capabilities and task separately.

A goal run lives in the current application runtime. `keepActive` can preserve it across route or scope changes, but it does not persist across a reload or device change; use the continuity features described in [Task continuity across pages and tabs](/concepts/task-continuity-across-pages-and-tabs) for that.

The registration must also stay mounted. If the component that calls `pling.task.goal()` unmounts and runs its cleanup function, the catalog removes that goal and its active run. To carry a task across routes, register it from an application shell that stays mounted and keep the assistant surface there.

A goal does not grant permission. Every action keeps its own risk, confirmation, scope and audit. It does not save either. Saving is always the page's own action.

## The catalog decides what can start now

A page registers tasks with `pling.task.goal()` or `pling.task.define()`. The task catalog decides which tasks are available in the current context and keeps at most one active.

```ts
pling.task.goal({
  ...courseGoal,
  route: "/courses",
  scope: "course-catalogue",
});
```

- `route`: available only on a matching route;
- `scope`: available only while a region exists;
- `keepActive`: whether an explicitly started task survives a temporary context change;
- omitting both means the whole page, but a person or the model still has to start it.

Keeping availability in the catalog means the page and the assistant do not maintain separate answers. The page renders real controls, the catalog decides whether the task can start, and the executor decides whether an action may run.

## The assistant may choose a task, not invent one

Every turn, the model receives the available goals or tasks. When the person says “create a yoga course”, it can call the narrow `pling_start_task` action:

```json
{
  "task": "course.create"
}
```

The action accepts only a currently available task id. An unknown id returns `INVALID_ARGS`. The model cannot assemble a workflow that was never registered, and cannot bypass an action's own permissions.

While a goal is active, the model also sees `pling_complete_task`. It calls this only when success criteria hold. It closes the goal and writes no business data.

For advanced tasks, the model may also see `pling_update_task`, `pling_focus_field`, `pling_review_task`, `pling_propose_save` and `pling_cancel_task`. The task declaration decides which of these exist; they are not all open by default.

Three boundaries hold at once:

| Layer | Owns | Does not own |
| --- | --- | --- |
| Page | Real controls, regions, records, save handler | Intent matching, task scheduling |
| Task catalog | Availability, activation, cancel, complete | Business writes, relaxed permissions |
| Model | Understanding the turn, choosing actions, explaining results | Inventing actions, bypassing confirmation |

## Catch what the person already said

Creating a course needs many values. Asking one by one turns the conversation into a form interview. This example puts no intent classifier in the page and no fixed “what to ask next” script in the task.

The person says:

```text
Pregnancy yoga, Chen Jing, 2 stars, monthly card, write the intro
```

The model sees the goal, constraints, page actions, draft record and gaps. It treats the sentence as several values and calls page actions to write name, teacher, difficulty, eligible cards and introduction into the real form. Then it asks only for what is genuinely missing, such as the cover.

If a teacher is not in the list, it asks instead of substituting a similar name. If the person says “fill it however”, the action description allows a draft only under explicit delegation. Without that, it does not invent content.

Validation belongs to the page. Native `min` / `max`, the option set of a `select`, and disabled or read-only state are checked at write time. A wrong type, an unknown option or a missing field returns a reason instead of leaving a half-applied form.

## Resolve references into something a person can confirm

In a real task, people say “Li Na's membership card”, not `student_0018`. The model should not guess the key and the person should not type it.

Advanced tasks can declare a `lookup` field:

```ts
const studentField: TaskField = {
  name: "studentRef",
  label: "Student",
  type: "lookup",
  minChars: 2,
  searchAction: "search_students",
  lookup: async (query, { signal }) => api.searchStudents(query, { signal }),
};
```

The field declaration alone does not register a model action. In the current API, register a narrow read action with the same lookup function using `registerTaskLookupActions` from `@plingjs/vanilla`; pass the task definitions, the page registry, and a warning callback. The task UI and agent then use the same search function. The model calls `search_students`, receives the candidates, and uses the selected stable value. Duplicate names must show candidates and masked details; it must not silently pick the first. See the [guided task API reference](/reference/guided-task-api) for the registration contract.

Small sets can use `values`. Large lists use asynchronous lookup so thousands of records never enter the context.

## Bind the selected record, not a hidden id

Many tasks start from a table row or a detail page. When the person clicks “write a note”, the page already knows which lesson or order is selected.

`TaskBinding` carries that page fact:

```ts
const addNote: TaskDefinition = {
  id: "lesson.note",
  title: "Write a lesson note",
  requiresRecord: true,
  fields: [{ name: "note", label: "Note", type: "textarea" }],
  steps: [{
    label: "Save the note",
    action: "update_lesson_note",
    args: (values, binding) => ({
      lessonId: binding.record?.id,
      note: values.note,
    }),
  }],
};
```

When `requiresRecord` is true and no record id exists, `start()` throws. A task list should show the task as an entrance, not allow it to start without context.

## Keep one execution path

The task layer does not create a second executor. Advanced task steps call registered actions through the same executor, confirmation and audit path.

```ts
const controller = createTaskController({
  invoke: (action, args) => executor.execute(action, JSON.stringify(args)),
});
```

The goal path is simpler: it executes nothing. The model calls page actions directly and the executor handles each one.

Neither path allows a generic `click(selector)` or `eval` escape hatch. Every operation must be a narrow action the page declared.

## Make progress readable

People need to know what is happening, what is missing and whether something failed. The task snapshot carries that visible state.

| State | What it means | How to resume |
| --- | --- | --- |
| `collecting` | More information is needed | Fill the named fields |
| `ready` | Ready to run | Run or switch tasks |
| `running` | A step is executing | Wait or cancel |
| `waiting` | Waiting for confirmation or a human handoff | Confirm, or complete it on the page |
| `verifying` | The action returned; the host is checking the result | Review evidence, then continue |
| `done` | Finished | Review the result |
| `failed` | A step failed | Read the reason, retry or change input |
| `cancelled` | The person stopped the task | Start again when ready |

A goal has only running and completed. It has no field rail and no step controller. The UI shows the goal, cancel and completion, not fake form controls.

## Human steps and ambiguity

Some steps can only be done by a person: signatures, one-time codes, payment confirmation, or a visual choice that cannot be described reliably. The task should pause and return control rather than simulate a click.

Mark the page action as a human handoff and provide a reason and, where possible, an `expect` check. Adapter syntax differs. The check should read the business state that proves the person completed the step, such as the selected file being attached to the draft.

The run enters waiting. The host observes the page and decides whether it completed. The model cannot choose the file or fake completion.

Ambiguity is different from a human step. When two students share a name, ask which one. When a lesson time conflicts, explain the conflict and offer another time. Do not silently substitute a record or leave a half-finished state.

## Failure is part of the contract

A save without required fields must not run. A failed write stops. An optional step may be skipped, but the person must see it. Cancellation aborts the current step and must not report success.

An action's `expect` verifies the result:

```ts
expect: {
  desc: "The new course appears first in the catalogue",
  check: () => courseIsFirstInCatalogue(newCourseId),
}
```

This is the shape of the check; `courseIsFirstInCatalogue` stands for an application-owned read of the current business state. The executor checks it after the action returns. A failed condition produces a visible reason. The result card should show read-back evidence, not a pre-written success message.

## Where the implementation lives

Business task definitions stay in the application. The framework-neutral run model lives in `@plingjs/agent`. The action registry and executor stay in `@plingjs/core`. Task rendering belongs to adapters, not the agent loop.

The task catalog handles availability, activation and command forwarding. The assistant surface subscribes to it and displays the active task guide in its own conversation UI. A business page does not need a separate chat shell. The adapter-specific reference explains how to mount that surface.

Vue 3, React, Vue 2.7 and vanilla JS connect to the shared task catalog. Each adapter renders the guide through its UI integration. Vue 2.7 inherits `pling.task` from the vanilla runtime and mounts the assistant through the DOM dock; it does not use Vue 3 components.

For an external agent, describe the corresponding job separately with Surface `tasks`. Surface does not automatically export the in-page task registration. The Surface task names the exposed capabilities that belong to the job; it does not grant permission. `invoke` still goes through the exposed list, session scope, approval and audit.

## Runnable examples

[Case 06: a persistent goal](/demos/course-workspace-vue3/?lang=en) registers one goal. The page is the original course workspace. The assistant opens the dialog, operates real fields, asks the person to upload the cover, saves, and reads the catalogue back.

[Case 07: directives only](/demos/course-create-directives-vue3/?lang=en) uses the same page without the task layer. It is the comparison: when page actions already express the job, no goal is needed.

Both examples include full source and integration notes on the [example page](/examples/course-workspace-vue3).

## Checklist

- A person can start without writing a prompt; a goal appears only where route and scope allow.
- Starting a goal does not open a dialog, fill a field or save.
- Every field maps to a real action a person can perform.
- Custom controls use real clicks or parameterised actions, not a second form.
- Duplicate lookup results require an explicit choice.
- Row tasks get the record from a binding, not a hidden input.
- Every write goes through the existing executor and a read-back check.
- The UI distinguishes success, failure, cancellation and human waiting.
- The page satisfies all success criteria before a goal is completed.
- Raw action ids and arguments appear only in diagnostics.
