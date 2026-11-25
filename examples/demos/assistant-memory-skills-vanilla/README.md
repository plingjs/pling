# User memory and custom skills (Vanilla JS)

This case uses ordinary DOM elements. It registers the ticket as a read-only
record, declares the reply textarea as a fill action, and mounts the shared Pling
dock. The assistant can draft a response, but the example cannot send a message
or issue a refund.

Profile edits save automatically. With Memory enabled, an explicit request such
as “Remember that I prefer concise replies” is saved locally; ordinary chat is
not captured. New skills match locally by name or keywords, with at most three
included per request. They do not add page actions or permissions.

## Run

From the repository root:

```bash
pnpm dev:examples
```

Open `http://127.0.0.1:5191/demos/assistant-memory-skills-vanilla/?lang=zh`.
Remove `?lang=zh` for English. Model requests use the shared local gateway.

## Source map

- `src/main.ts` — DOM rendering, `pling.record`, `pling.tool`, and dock setup.
- `examples/shared/assistant-preferences/copy.ts` — bilingual ticket and sample settings.
- `examples/shared/assistant-preferences/styles.css` — shared case layout.
- `index.html` — standalone Vite entry.

The [Vanilla JS tutorial](/zh/vanilla/user-memory-and-custom-skills) explains the storage boundaries and integration steps.
