# User memory and custom skills (React 16.3)

This case runs on React 16.3 and uses the pre-Hooks Pling entry. It shows a
browser-local memory, a user-authored support skill, a ticket record, and a
declared reply field. The assistant can fill a draft; the page does not send it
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

Open `http://127.0.0.1:5191/demos/assistant-memory-skills-react16/?lang=zh`.
Remove `?lang=zh` for English. Model requests use the shared local gateway.

## Source map

- `src/App.tsx` — React 16 class component, `PlingRecord`, `PlingTool`, and `AgentDock`.
- `src/main.tsx` — `ReactDOM.render`, legacy Provider, local profile key, and model setup.
- `examples/shared/assistant-preferences/copy.ts` — bilingual ticket and sample preference text.
- `examples/shared/assistant-preferences/styles.css` — shared case layout.

The [React tutorial](/zh/react/user-memory-and-custom-skills) explains the storage boundaries and integration steps.
