---
id: V3-26
title: "User memory and custom skills"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# User memory and custom skills

Support agents may want the assistant to keep replies concise and friendly, or to check payment and class usage before discussing a refund. This Vue 3 example shows how users can save those preferences in the assistant panel and use them to draft a reply for a support ticket.

<DemoPlayground id="assistant-memory-skills-vue3" />

## What the example does

The assistant reads the current ticket and fills the page's reply draft. The user can review and edit that draft. The example has no action to send a message or issue a refund, so memory and skills cannot enable those operations.

## Try the example

1. Open the support assistant in the lower-right corner and select **Personal settings**.
2. Enable **Memory** and enter a lasting preference, such as “Keep replies concise and friendly.” Memory is off by default; ordinary chat is not summarized into memory.
3. Return to chat and send: “Remember that I prefer concise, friendly replies.” This is saved in the current browser only when both Memory and **Automatically save explicit remember requests** are enabled.
4. Add a refund skill with the checks to follow and keywords such as `refund` and `cancellation`.
5. Ask: “Use my memory and refund skill to draft a reply for the current ticket.” Review the draft, then edit or clear it.

Settings save automatically; there is no Save button below the fold. Clearing memory takes effect immediately and offers Undo for eight seconds. After a refresh, personal settings remain in this browser; the chat transcript does not return.

## How memory and skills differ

| Setting | What it stores | When it enters a model request |
| --- | --- | --- |
| Memory | A lasting preference or stable background, such as reply tone | Included when Memory is enabled; automatic capture also requires its own switch |
| Custom skill | Reusable steps, checks, and preferences | Set to apply every time, or matched against the current request and page context |

A skill here is plain-text guidance stored in Personal settings. It is not code, an npm package, or a coding-agent skill. It does not register a page action, grant permissions, or replace business rules.

For keyword matching, Pling locally compares the skill name and user-entered keywords with the current request and labels declared by the page. This is lexical matching, not semantic search, and it does not make another model request. At most three relevant skills enter a turn's context. Older saved skills without matching settings continue to apply every time for compatibility.

## Add it to a Vue 3 application

### Choose a storage key for user settings

Set `profileStorageKey` when creating Pling to separate browser-local settings by application or signed-in user:

```ts
import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

const pling = createPling({
  agent: {
    // account comes from the application's existing authentication state
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

createApp(App).use(pling.plugin).mount("#app");
```

When multiple accounts share a browser, derive a distinct key from a stable user ID and clear that user's data according to the application's sign-out policy.

### Declare the ticket and reply draft

The page keeps its own state and controls. `v-record` exposes the current ticket; `v-tool` exposes only the operation that fills the reply draft:

```vue
<article v-record="{ data: ticket, label: ticket.subject }">
  <!-- Current ticket details -->
</article>

<textarea
  v-model="reply"
  v-tool="{ id: 'reply_draft', action: 'fill', desc: 'Fill the reply draft' }"
/>

<AgentDock title="Support assistant" />
```

The assistant panel manages memory and skills. Before a model request, the adapter adds enabled memory and matching skills. Application code does not need to splice preferences into every prompt or register extra actions for them.

## Storage, matching, and privacy

- Settings live in `localStorage` for the current browser and origin. They are not synchronized across devices.
- Pling tests browser storage access, write, read, and removal first. If the browser blocks storage, the settings panel says that saving is unavailable.
- Same-origin page scripts and browser extensions may read these values. When enabled, relevant text is sent with model requests to the service configured by the application.
- Do not store passwords, API keys, payment details, or other sensitive information. Disabling Memory keeps its text in the browser but excludes it from model requests; users can edit or delete it in Personal settings.
- The explicit-memory check only controls local saving. A request that is not saved still goes to the model in the current turn, so users should not paste secrets into chat.
- Memory accepts up to 2,000 characters. A profile can contain up to 8 skills; each skill name is limited to 80 characters and its instructions to 2,000 characters.
- The default key is `pling:assistant-preferences:v1`. Multi-account applications should use an account-scoped key and clear it according to their sign-out policy.

Memory and skills provide context to the model; they are not credentials. They cannot add page actions or override the user's current request, application permissions, or confirmation rules.

## Run and verify

From the repository root, start the example:

```bash
pnpm dev:examples
```

Open the [User memory and custom skills live example](/demos/assistant-memory-skills-vue3/). See the [example source and file guide](/examples/assistant-memory-skills-vue3) for the complete implementation.

Verify that disabled memory is excluded from a request; an explicit “Remember…” request is saved only when its switches are on; the refund skill is included only when set to apply globally or when it matches the current request; and the assistant fills the draft without sending a message or issuing a refund.
