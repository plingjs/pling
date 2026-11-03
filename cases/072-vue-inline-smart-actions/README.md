# 072 · Inline smart actions

Embed one shared agent surface in a business workbench while keeping multiple developer-defined
"smart action" entrances around the page.

- `v-task` / `pling.ask()` are human entrances; they are never exposed as agent tools.
- `<AgentInline>` has no fixed positioning, z-index, launcher, or overlay.
- Every entrance talks to the same runtime, history, approval gate, and activity ledger.

```bash
pnpm --filter @plingjs/case-072-vue-inline-smart-actions dev
pnpm --filter @plingjs/case-072-vue-inline-smart-actions test
```

See [`docs/TUTORIAL.md`](./docs/TUTORIAL.md) for the full walkthrough.
