---
id: V2-10
title: "User memory and custom skills"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# User memory and custom skills

Vue 2.7 applications can reuse Pling’s profile UI instead of building a separate settings view for memory and skills. This chapter uses a support ticket: the user saves a response preference and a refund-check procedure, then the assistant drafts a response in the existing reply field.

<DemoPlayground id="assistant-memory-skills-vue2" />

## Create the Vue 2.7 adapter

Create Pling in the application entry, choose a user-scoped profile key, and install the plugin:

```ts
import Vue from "vue";
import { createPling } from "@plingjs/vue2";

const pling = createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

Vue.use(pling.plugin);
```

The runnable workspace demo aliases its Vue 2 dependency as `vue2` so Vue 2.7 and Vue 3 can coexist. A normal Vue 2.7 application imports from `vue`.

Keep the existing Vue 2.7 template. `v-record` exposes only the ticket fields needed to draft a response; `v-tool` binds the actual textarea:

```html
<article v-record="{ data: ticket, label: ticket.subject }">
  <!-- ticket details -->
</article>

<textarea
  v-model="reply"
  v-tool="{ id: 'reply_draft', action: 'fill', desc: 'Fill the reply draft' }"
></textarea>
```

The assistant entry uses the shared DOM dock:

```ts
pling.dock({ title: "Support assistant", placeholder: "Ask about this ticket…" });
```

The dock manages personal preferences. Vue components do not need to watch memory fields, assemble system prompts, or copy local storage into business state.

## What memory and skills cannot do

Memory starts disabled and is written by the user. When memory and its default-on automatic capture option are enabled, only explicit requests starting with “Remember…” are saved; ordinary chat is never inferred or archived. Edits save automatically; clearing memory takes effect immediately and offers Undo for eight seconds. A new skill defaults to local matching against the current request and safe page labels by its name or keywords; Pling selects at most three per turn without another model call. Users can set a skill to apply globally; older saved skills remain global for compatibility. Skills are plain-text procedures, not scripts or permission declarations. They do not add page actions, bypass confirmation, or change page permissions.

This example declares only ticket reading and draft filling. It has no action for sending a message or issuing a refund, so the model cannot perform either operation through the page.

## Storage, limits, and privacy

Pling checks whether the current browser can access and read/write `localStorage`. The settings UI reports when storage is unavailable; edits are saved automatically, and a failed write is not treated as successful. Clearing memory writes immediately. The default key is `pling:assistant-preferences:v1`; memory is limited to 2,000 characters, and a profile supports up to 8 skills with an 80-character name and 2,000-character instruction limit each. A request rejected by the memory-save check still goes to the model in the current turn; do not paste secrets into chat.

Use an account-scoped key when several signed-in users share one browser, and clear the corresponding data according to your sign-out flow. Preferences remain on this origin and do not sync across devices. Enabled text is sent to the configured model service with model requests. Same-origin scripts and browser extensions may read it, so do not store passwords, API keys, or sensitive personal information. This feature does not save chat history.

## Run the example

```bash
pnpm dev:examples
```

Open the [Vue 2.7 live example](/demos/assistant-memory-skills-vue2/) or `http://127.0.0.1:5191/demos/assistant-memory-skills-vue2/` locally. The [source page](/examples/assistant-memory-skills-vue2) includes the integration steps. This case targets Vue 2.7. Earlier Vue 2 versions can use the Vanilla JS adapter and register/clean up declarations through the page’s own lifecycle.
