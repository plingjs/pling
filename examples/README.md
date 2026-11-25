# Pling examples

These are the curated examples used by the public documentation and playground
on [plingjs.dev](https://plingjs.dev). Each example owns its business UI, the
minimal Pling integration, and the local model connection used at runtime.

`examples/apps/todo-surface-auth/` is the complete authenticated Todo
application: page assistant, BFF-owned sessions, Surface pairing, external-agent
access, and page-side approval. It is also the deployment reference for the
public `todo.plingjs.com` service.

Two retrofit labs show the same application before and after Pling:

| Folder | Baseline | Integrated | Purpose |
| --- | --- | --- | --- |
| `apps/retrofit-starter/` | `:5230/baseline/` | `:5230/` | Smallest useful retrofit: scopes, actions, records, state, assistant |
| `apps/retrofit-full/` | `:5231/baseline/` | `:5231/` | Order desk with one business tool and a narrowed external Surface |

The baseline pages import no `@plingjs/*` code. The integrated pages share the
same business functions, copy, and CSS, so the diff stays reviewable. Each
README contains the step-by-step retrofit, a change map, verification, and the
automation boundary. The reusable process lives in
`skills/retrofit-pling/SKILL.md`.

Each folder under `demos/` is a standalone HTML entry. It owns its business UI,
the minimal Pling integration, and the local model connection used by the live
example. The documentation site reads these same source files into its code
panel, so the shown code and the running page cannot drift apart.

The fourteen `demos/recipe-*` folders are the runnable counterparts of the task
recipes. Each has its own `README.md` with the page URL, what to try, the source
location, and any server dependency. Recipes that need a real request boundary
share `recipe-backends/access-service/`; the remaining recipes keep their state
inside the page.

The four `demos/assistant-memory-skills-*` folders demonstrate the same
browser-local memory and custom-skill workflow in Vue 3, React 16.3, Vanilla JS,
and Vue 2.7. They share one bilingual support-ticket scenario and one stylesheet.
The profile settings guide the model but do not register new page actions.

```bash
pnpm dev:examples
pnpm --filter @plingjs/examples build
```

`pnpm dev:examples` starts the example site, model gateway, and recipe access
service. When running the documentation playground with live embedded pages,
start both the examples and documentation servers with:

```bash
pnpm dev:docs
```
