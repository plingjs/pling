# User memory and custom skills (Vue 3)

This case shows how an assistant can use browser-local preferences while working
with a page. The user adds a preferred response style as memory and a repeatable
refund-review procedure as a custom skill. Pling uses the current ticket record
and fills the reply draft through a declared Vue control.

The example never sends the reply or issues a refund. Memory and skills guide the
model; the page's declared action remains the only way to change the draft.

## Run

From the repository root:

```bash
pnpm dev:examples
```

Open `http://127.0.0.1:5191/demos/assistant-memory-skills-vue3/?lang=zh`.
Remove `?lang=zh` for English. The browser sends model requests through the
shared local gateway. Provider credentials stay outside the browser bundle.

## Try it

1. Open the assistant and select **个人设置 / Profile**.
2. Enable Memory and leave automatic capture on. Send “Remember that I prefer concise, warm replies.” in chat; the preference is saved locally. Ordinary chat is not captured.
3. Add a skill, copy the example instructions, and add `refund` as a match keyword. Changes save automatically; no Save button is needed.
4. Return to chat and use the suggested prompt. Pling locally selects up to three relevant skills for each request.
5. Confirm that the assistant fills the draft. Turn memory or the skill off,
   then compare another response.
6. Refresh. The profile remains in this browser; the chat transcript is not
   saved by this feature.

## Source map

- `src/ProfileMemoryDemo.vue` — ticket record, declared reply field, and dock.
- `src/main.ts` — Vue 3 setup, local profile key, locale, and turn limit.
- `examples/shared/assistant-preferences/copy.ts` — bilingual scenario and sample instructions.
- `examples/shared/assistant-preferences/styles.css` — shared case layout.

The [Vue 3 tutorial](/zh/vue/user-memory-and-custom-skills) explains the storage boundaries and integration steps.
