---
id: J-16
title: "User memory and custom skills"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# User memory and custom skills

A vanilla application can offer user-editable assistant preferences without adding a state library or building another chat UI. Pling’s DOM dock includes **Personal settings** and reads enabled memory and skills before a model request.

The example follows a support-ticket workflow. The page exposes a read-only ticket record and fills the existing reply textarea. It has no message-send or refund capability.

<DemoPlayground id="assistant-memory-skills-vanilla" />

## Connect the page

Create the runtime, set the profile key, and use ordinary DOM APIs to declare the ticket, textarea, and assistant entry:

```ts
import { createPling } from "@plingjs/vanilla";

const pling = createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

const offRecord = pling.record(ticketElement, {
  id: ticket.id,
  label: ticket.subject,
  fields: { subject: ticket.subject, plan: ticket.plan, payment: ticket.payment },
});

const offReply = pling.tool(replyElement, {
  id: "reply_draft",
  action: "fill",
  desc: "Fill the reply draft",
});

const dock = pling.dock({ title: "Support assistant" });
```

If you omit `profileStorageKey`, Pling uses the default key. A signed-in application should use a stable account identifier as the suffix, without putting personal details such as an email address or phone number in the key itself.

## User workflow

The user opens **Personal settings**, enables memory, and writes a preference. Edits save automatically after a short pause; there is no separate Save button. Clearing memory takes effect immediately and offers a brief Undo action. The user can then add a skill with repeatable business checks and ask for a response based on the current ticket.

Memory starts disabled. When memory and its default-on automatic capture switch are enabled, a request that starts with “Remember…” is saved locally; ordinary conversation is never inferred or archived as memory. New skills default to matching the current request and safe page labels by name or keywords; Pling selects at most three per turn without another model call. The user can mark a skill global. Older saved skills remain global for compatibility. A skill is plain text; it does not execute scripts or register Pling actions. The example has no send or refund action, so Pling can only place a draft in the textarea.

## Browser storage and model requests

Before showing profile controls, Pling probes `localStorage` access, write, read, and removal. If browser privacy settings block storage or quota is exhausted, the settings are disabled or the failed save is reported. Text edits are saved automatically after a short debounce; clearing memory writes immediately and offers Undo for eight seconds.

Preferences stay in the current browser and origin. Memory is limited to 2,000 characters; a profile can contain up to 8 skills, each with an 80-character name and 2,000-character instruction limit. Enabled text is included in later model requests and sent to the model service configured by the application. Same-origin scripts and extensions may also read `localStorage`; do not save passwords, provider keys, or sensitive data. A request rejected by the memory-save check still goes to the model in the current turn; do not paste secrets into chat.

For multi-account applications, isolate the profile key and clear the user’s data according to the sign-out policy. `localStorage` does not provide cross-device sync, and this feature does not save conversation history.

## Run and inspect

```bash
pnpm dev:examples
```

Open the [Vanilla JS live example](/demos/assistant-memory-skills-vanilla/) or `http://127.0.0.1:5191/demos/assistant-memory-skills-vanilla/` locally. The [example source page](/examples/assistant-memory-skills-vanilla) contains the complete integration guide.
