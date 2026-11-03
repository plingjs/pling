# Vue 2.7 Todo

This case proves that the Vue 2 adapter is a real adapter, not a documentation
placeholder. It uses a normal Vue 2.7 component and the same DOM runtime as the
Vue 3, React, and vanilla adapters.

```bash
pnpm --filter @plingjs/case-078-vue2-todo-basic dev
pnpm --filter @plingjs/case-078-vue2-todo-basic test
```

What is exercised:

- `v-tool`, `v-scope`, and `v-record` directives;
- read-only state through `useAgentState`;
- record actions such as `toggle@t1` and `remove@t1`;
- the shared assistant dock through `pling.dock()`.

Not included in this case: Vue 2.6 and earlier, `v-feedback`, guide targets,
model-settings UI, and the Vue 3 debug inspector.
