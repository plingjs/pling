---
id: R-26
title: "User memory and custom skills"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# User memory and custom skills

People should not have to repeat stable preferences in every chat. The React adapter puts user-maintained memory and custom skills in the assistant’s **Personal settings** and adds enabled content to model requests.

This chapter uses a support ticket: the assistant reads the current record and drafts a response into the page’s existing textarea. The person reviews and sends it.

<DemoPlayground id="assistant-memory-skills-react16" />

The live example above runs on React 16.3 and uses `@plingjs/react/legacy` to verify the no-Hooks path. The Hooks setup in this chapter applies to React 16.8 and newer. React 16.3–16.7 applications can follow the example’s `PlingProvider` and render-prop integration; profile behavior is the same.

## What these settings can do

Memory is for durable preferences such as “be concise and friendly.” A custom skill stores a reusable text procedure, such as checking payment and usage before discussing a refund. Memory starts disabled. Edits save automatically; clearing memory is immediate and offers Undo for eight seconds. With memory enabled, the default-on capture setting saves only explicit requests that start with “Remember…”. Ordinary chat is never inferred or archived as memory. New skills default to local matching against the current request and safe page labels using the skill name or keywords; at most three are selected per turn. A user can make a skill global. Older saved skills remain global for compatibility. These are user-maintained settings, not executable extensions, and they do not add tools or permissions.

The example declares a ticket record and a `reply_draft` fill action. It declares no send or refund action. Even if a skill says “complete the refund,” the assistant has no such capability on this page.

## Configure a React application

Choose the profile storage key when creating Pling. Use a stable account identifier when a browser can be shared by several signed-in users:

```tsx
import { createRoot } from "react-dom/client";
import { createPling, PlingProvider, AgentDock } from "@plingjs/react";

const pling = createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

createRoot(document.getElementById("root")!).render(
  <PlingProvider pling={pling}>
    <TicketPage />
    <AgentDock title="Support assistant" />
  </PlingProvider>,
);
```

This mount code is for React 18 and newer. React 16.8–17 use the same component tree with `ReactDOM.render`; React 16.3–16.7 use the `/legacy` integration below.

Use the normal React data flow to expose the record and bind the real control:

```tsx
<PlingRecord value={{ id: ticket.id, label: ticket.subject, fields: ticket }}>
  {(ref) => <article ref={ref}>{ticket.subject}</article>}
</PlingRecord>

<PlingTool options={{ id: "reply_draft", action: "fill", desc: "Fill the reply draft" }}>
  {(ref) => <textarea ref={ref} value={reply} onChange={updateReply} />}
</PlingTool>
```

`AgentDock` uses the shared profile UI. The application does not need a second preference store in its business components or a handler that copies chat settings into React state.

## React 16.3–16.7

The feature also works without Hooks. The legacy example uses `@plingjs/react/legacy`, a class component, and `ReactDOM.render`; `PlingRecord` and `PlingTool` bind actual DOM nodes with render props. The stored preference behavior is the same—the component integration differs.

## Local storage and request boundaries

Pling checks whether `localStorage` can be accessed and read/written before offering profile editing. Changes are saved automatically after a short debounce, and a failed write is reported. Clearing memory writes immediately and offers Undo for eight seconds. Memory is limited to 2,000 characters; a profile supports up to 8 skills, each with an 80-character name and 2,000-character instruction limit. A request rejected by the memory-save check still goes to the model in the current turn; do not paste secrets into chat.

The default key is `pling:assistant-preferences:v1`. Enabled text is added dynamically before a model request. Chat history is not saved by this feature, and preferences do not sync across devices. Same-origin scripts and extensions may read the storage, and enabled text is sent to the model service configured by the app. Do not store secrets or sensitive personal data.

Disabling memory or one skill excludes it from the next request; its text remains in local storage until edited or deleted. The latest user instruction takes priority, and application actions and confirmation rules do not change.

## Run the example

```bash
pnpm dev:examples
```

Open the [React 16.3 live example](/demos/assistant-memory-skills-react16/) or `http://127.0.0.1:5191/demos/assistant-memory-skills-react16/` locally. Read the [source and integration guide](/examples/assistant-memory-skills-react16). For React 19, use `@plingjs/react`; React 16.3–16.7 projects use the `/legacy` entry.
