---
id: C-05
title: Approval and human handoff
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Approval and human handoff

An agent can prepare a business operation, but some operations need a person's decision and some steps must be performed by the person. Pling models these as two different controls:

- **Approval** asks whether the agent may run this invocation. The agent remains the actor.
- **Human handoff** pauses execution so the person can complete a step the agent must not perform.

Neither control replaces authentication, backend authorization, or an organization's approval workflow. The backend remains responsible for deciding whether the signed-in user may change the resource.

## Choose the human control

| Need | Pling control | What happens |
| --- | --- | --- |
| The agent may proceed only after the user agrees | Approval | The runtime waits for a decision, then either runs or denies the declared action |
| The user must enter a code, choose a local file, use a hardware key, or pass a biometric check | Human handoff | The runtime does not call the action handler; it waits while the user performs the step |

Approval and handoff can occur in the same workflow. For example, the user may approve an export, enter a one-time code themselves, and let the page finish generating the file. Approval covers the agent's invocation; handoff assigns the code-entry step to the person.

## Set a policy for each action

The runtime resolves an action's policy from its `kind`, the app's `defaultApproval`, and the action's `confirm` declaration. The default `defaultApproval: "danger"` asks only for dangerous actions; `"kind"` also asks for writes. An explicit `confirm` setting takes precedence.

| Declaration | Resolved behavior |
| --- | --- |
| No `confirm`; `kind: "read"` or `"write"`; default is `"danger"` | No prompt |
| No `confirm`; `kind: "write"`; default is `"kind"` | Ask; the user may be offered “always allow” for this action shape in this runtime session |
| `confirm: true` on a read or write action | Ask; a session shortcut may be offered |
| `kind: "danger"` (unless explicitly overridden by `confirm: false`) or `confirm: "always"` | Ask every time; no session shortcut |
| `confirm: false` | Do not ask; use only when the application deliberately accepts that policy |

For example, a workspace name can be saved with one confirmation, while resetting the workspace requires a decision every time:

```ts
const saveAction = {
  id: "save_workspace_name",
  kind: "write",
  confirm: true,
  run: saveName,
};

const resetAction = {
  id: "reset_workspace",
  kind: "danger",
  confirm: "always",
  run: resetWorkspace,
};
```

The session shortcut applies to the same action shape, not to every action. For row actions, different records can share one shape: allowing `note@order:101` may also allow `note@order:102` in the same runtime session. Do not offer this shortcut for actions that must be approved separately per record. A destructive action should normally ask every time. A compound action normally asks again if a later step has a stricter risk than the approved scope; an explicit `confirm: false` overrides that prompt, and a handoff step is performed by the user instead. Resuming a flow does not widen the earlier decision.

The runtime asks only after it has parsed and validated the arguments. If an action requires a prompt but no confirmation channel is configured, the call is denied. A timeout or cleared prompt is also a denial; it never silently approves the call.

## Know what approval establishes

Approval is a decision about one invocation. The confirmation request carries the action id, description, risk, and arguments. A custom confirmation UI should describe the business consequence and show any target or value that materially changes it. Avoid vague prompts such as “Allow action?”

| Approval establishes | Approval does not establish |
| --- | --- |
| A person allowed this invocation to proceed | The person's identity, role, or authority in the backend |
| The runtime received a positive decision for the displayed operation | That the backend accepted the request or the business change succeeded |
| A denied invocation did not enter the declared handler | Durable consent for another target, action, or session |

The built-in confirmation UI is an interaction gate, not a compliance record. For high-value operations, the server should authorize the current user and resource and, where required, create a durable approval record bound to the operation and its arguments.

## Declare a human-only step

Use `handoff` when the user must act through the page's own controls. The normal action handler is skipped. The runtime waits for the user to finish, cancel, or reach the timeout. The default timeout is five minutes; an action or runtime can configure another limit.

```ts
const publishAction = {
  id: "publish_changes",
  kind: "danger",
  handoff: {
    reason: "Enter the verification code, then publish the changes.",
    expect: {
      desc: "The changes are published",
      check: () => isPublished(),
    },
  },
};
```

An `expect` check is the evidence that the business result occurred. Clicking “Done” only reports that the person finished the step; it does not prove the page accepted it. Without an expectation, Pling can record the user's completion claim and compare page snapshots, but it cannot verify the business condition independently.

The handoff may include ordered instructions and visual highlights. A highlight guides the person; it does not register or read a control by itself. If the application separately exposes that field through a record or state view, that declaration can still send its value to the model. Put `handoff` on the specific human-only step. Marking an entire compound operation as handoff transfers the whole operation to the user.

Handoff does not trigger a second approval prompt for the same step: the user performs it. Agent-executed steps around it still follow their own approval policy.

## Recover without repeating work

| Outcome | What Pling knows | Safe next step |
| --- | --- | --- |
| `PERMISSION_DENIED` | The declared agent handler did not run | Explain the decision or ask what the user wants to do next |
| `HANDOFF_CANCELLED` | The user cancelled; their earlier page changes may remain | Inspect the current page before continuing |
| `HANDOFF_TIMEOUT` | The runtime stopped waiting; the page may have changed | Inspect the page or ask the user where they stopped |
| `HANDOFF_FAILED` | The handoff was unavailable or its expected result was not observed | Check the page and resolve the cause before another attempt |

These results are not automatic retry instructions. A timeout or failed expectation does not prove that nothing happened. Read the page state or ask the user before repeating a manual or destructive step.

## Review before shipping

- Describe the business effect and target in the action description.
- Choose `kind`, `defaultApproval`, and `confirm` based on consequence and reversibility.
- Use “ask every time” for destructive operations and other decisions that must not be remembered for a session.
- Keep backend authentication and authorization on the server.
- For handoff, name the human-only step and declare a check for the business result.
- Test approve, deny, timeout, cancellation, and a failed expectation; verify that retries do not duplicate work.

## Summary

Approval lets the agent perform a particular invocation after a person agrees. Human handoff pauses the agent path and asks the person to perform a specific step. Use the control that matches the actor, verify the business result, and let the backend enforce actual authority.
