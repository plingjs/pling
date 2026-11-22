---
id: V3-26
title: "User memory and custom skills"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# User memory and custom skills

Support agents should not have to repeat “keep replies concise” or “check class usage before discussing a refund” in every conversation. Personal settings let users keep those preferences in the current browser and apply them to later requests when enabled.

This Vue 3 example follows a support-ticket workflow. The page exposes the current ticket and a reply draft. The user adds a memory and a refund skill in the assistant’s **Personal settings**. Pling drafts a reply into the page’s real textarea; the user still reviews and sends it.

<DemoPlayground id="assistant-memory-skills-vue3" />

## Memory and skills serve different purposes

| Setting | Use it for | Default behavior |
| --- | --- | --- |
| Memory | Stable preferences, such as “be concise and friendly” | Off; the user writes and enables it. Explicit “Remember…” requests can be saved automatically |
| Custom skill | Reusable text procedures, such as refund checks | User-created; matched to a request or set to run globally |

Here, a skill is plain-text guidance stored in personal settings. It is not executable code, an npm package, or an Agent Skill specification, and it does not register a page action. Pling does not collect or infer memories from ordinary chat. A new skill is matched locally by name and optional keywords against the current request and safe page labels; at most three relevant skills are added per turn. This selection does not make another model request. Older saved skills remain global for compatibility.

## Try the example

1. Open the assistant and select **Personal settings**.
2. Enable Memory and enter the response preference shown on the page. Changes save automatically.
3. Add a skill, enter the refund checks shown on the page, and choose its matching keywords.
4. Return to chat and ask: “Use my memory and refund skill to draft a reply.”
5. Review the page draft. Disable memory or the skill and compare a new response.

The page declares only a ticket record and a draft-fill action. It has no send or refund action, so personal guidance cannot turn “draft” into “send” or “refund.”

Memory stays off until the user enables it. The automatic capture switch is on by default, but it saves only explicit “Remember…” requests; it does not summarize or archive ordinary chat. Edits save automatically after a short pause. Clearing memory is immediate and can be undone for eight seconds.

## Configure a Vue 3 application

Set `profileStorageKey` when creating the adapter. A user-scoped key separates preferences when multiple accounts share a browser:

```ts
import { createApp } from "vue";
import { createPling } from "@plingjs/vue";
import App from "./App.vue";

const pling = createPling({
  agent: {
    profileStorageKey: `pling:assistant-preferences:${account.id}`,
  },
});

createApp(App).use(pling.plugin).mount("#app");
```

Declare the page data and control as usual:

```vue
<article v-record="{ data: ticket, label: ticket.subject }">
  <!-- ticket details -->
</article>

<textarea
  v-model="reply"
  v-tool="{ id: 'reply_draft', action: 'fill', desc: 'Fill the reply draft' }"
/>

<AgentDock title="Support assistant" />
```

The dock owns the profile UI. The adapter reads enabled preferences before each model request, so application code does not need to splice memory into every prompt or register extra actions for personal guidance.

## Storage and privacy boundaries

- Before enabling profile settings, Pling probes `localStorage` access, write, read, and removal. If the browser blocks storage, the UI reports that settings are unavailable instead of claiming a save succeeded. It reports save status in a fixed bar; there is no separate Save button.
- Memory is limited to 2,000 characters. A profile can contain up to 8 skills; each name is limited to 80 characters and each instruction to 2,000 characters.
- The default key is `pling:assistant-preferences:v1`. Use a user-scoped key in shared-account applications, and clear that user’s data according to your sign-out policy.
- Data stays in the current browser and origin; it is not synchronized across devices. Same-origin scripts and browser extensions may read it. When enabled, the text is included in model requests and sent to the model service configured by the application.
- Do not store passwords, API keys, payment details, or other secrets. Disabling memory keeps its text on the device but excludes it from requests; users can edit or delete it in settings.

Memory and skills are model context, not authorization. The user’s latest explicit request takes priority, while declared actions, permissions, and confirmation rules remain the application’s boundary.

## Run and inspect

```bash
pnpm dev:examples
```

Open the [Vue 3 live example](/demos/assistant-memory-skills-vue3/). For local preview, use `http://127.0.0.1:5191/demos/assistant-memory-skills-vue3/`. The [source and integration guide](/examples/assistant-memory-skills-vue3) shows the complete example.

After refresh, profile settings should remain in this browser, while the chat transcript does not return. Disabling a preference should exclude it from the next request; the ticket record and reply action continue to work as declared by the page.
