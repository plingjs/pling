# 075 · Read-only debug inspector

The debug inspector reads the runtime already driving the chat. It shows the page projection,
the exact messages and tools sent to the model, the response, usage, and the request-time page snapshot.
It is read-only and disabled unless `<AgentDock debug>` is set.

```bash
pnpm --filter @plingjs/case-075-vue-debug-inspector dev
pnpm --filter @plingjs/case-075-vue-debug-inspector test
```

See [`docs/TUTORIAL.md`](./docs/TUTORIAL.md) for the full walkthrough.
