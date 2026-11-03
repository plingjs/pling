# 073 · Shared agent sidebar

Keep a busy business page in charge of its own grid while one shared agent sidebar opens from any
developer-defined smart action.

- `v-task` / `pling.ask()` are human entrances; they are never exposed as agent tools.
- `<AgentDock layout="sidebar">` attaches to a viewport edge, collapses to a small launcher, and
  degrades to a floating panel below 720px.
- Every entrance talks to the same runtime, history, approval gate, and activity ledger.
- Use `<AgentInline>` instead when the business grid should reserve a real column.

```bash
pnpm --filter @plingjs/case-073-vue-agent-sidebar dev
pnpm --filter @plingjs/case-073-vue-agent-sidebar test
```

See [`docs/TUTORIAL.md`](./docs/TUTORIAL.md) for the full walkthrough.
