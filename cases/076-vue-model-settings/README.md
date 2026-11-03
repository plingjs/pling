# 076 · Opt-in model settings

This case adds a model connection form to Pling Activity without changing the Todo page.

```vue
<AgentDock :model-settings="{ mode: 'byok', persist: 'session' }" />
```

`off` is the default. `readonly` shows an application-managed connection without exposing the key.
`byok` is for trusted local tools and internal pages; it is not the public-demo path.
Saving a connection cancels the old runtime, clears the conversation, and starts a new one.

```bash
pnpm --filter @plingjs/case-076-vue-model-settings dev
pnpm --filter @plingjs/case-076-vue-model-settings test
```

See [`docs/TUTORIAL.md`](./docs/TUTORIAL.md) for the walkthrough and security boundary.
