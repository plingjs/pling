# User memory and custom skills (Vue 2.7)

This case uses Vue 2.7 directives and the shared Pling dock. It exposes the current support ticket as a read-only record and the reply textarea as a fill action. The assistant can draft a reply, but the page cannot send it or issue a refund. Profile edits save automatically. With Memory enabled, an explicit request such as “Remember that I prefer concise replies” is saved locally; ordinary chat is not captured. New skills match locally by name or keywords, with at most three included per request. They do not add page actions or permissions.

## Run

From the repository root:

```bash
pnpm dev:examples
```

Open `http://127.0.0.1:5191/demos/assistant-memory-skills-vue2/?lang=zh`. Remove `?lang=zh` for English. The demo uses the shared local model gateway.

## Try it

1. Open the assistant and select **个人设置 / Profile**.
2. Enable Memory and leave automatic capture on. Send “Remember that I prefer concise replies” in chat.
3. Add a skill with the refund checks and `refund` as a match keyword. Changes save automatically.
4. Return to chat and use the suggested prompt.
5. Review the draft in the page. Disable either setting and compare a new response.

## Source map

- `src/main.ts` — Vue 2.7 render function, directives, dock, and profile key.
- `src/vue2-runtime.ts` — Vue 2.7 and adapter imports.
- `examples/shared/assistant-preferences/copy.ts` — bilingual ticket and sample preference text.
- `examples/shared/assistant-preferences/styles.css` — shared case layout.

The [Vue 2 tutorial](/zh/vue2/user-memory-and-custom-skills) explains the storage boundaries and integration steps.
