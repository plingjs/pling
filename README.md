# Pling · Page Intelligence

[简体中文](./README.zh-CN.md)

Pling adds an AI assistant to an existing web application. Declare the actions,
records, and state you want the assistant to use; it calls your application's
own controls and business logic. Your application still owns validation,
authorization, and the final outcome.

> Source version: `0.1.0`. Read the [release notes and support matrix](content/tutorial/SITE-06-releases-support-matrix-and-upgrades.en.md)
> for supported environments, upgrade guidance, and the current npm publication status.

## Try it

- [Live Todo example](https://plingjs.dev/examples/quickstart): add a task and
  mark an existing one complete. The hosted demo uses the site’s model gateway.
- [Vue 3 quick start (3.5.2+)](https://plingjs.dev/vue/quick-start-add-pling-to-a-vue-app)
- [React quick start](https://plingjs.dev/react/quick-start-add-pling-to-a-react-app)
- [Vanilla JavaScript and jQuery](https://plingjs.dev/vanilla/)

Install the adapter for your application (choose one):

```bash
npm install @plingjs/vue
# or: npm install @plingjs/react
# or: npm install @plingjs/vanilla
```

Follow the corresponding guide to register a few page actions and connect a
model. You do not need to rewrite your backend or expose every page control.
Keep model keys on your server.

## What you can build

- **In-app assistant.** Expose selected actions, records, regions, and read-only state.
- **Page-native execution.** Reuse the same handlers, validation, and confirmation gates as a person.
- **Task context.** Give the model the relevant records and state, not the whole application store.
- **External agent integration.** Use Pling's Agent Surface and reference gateway
  to let an authorized external agent discover and invoke selected capabilities.
- **Human control.** The application decides which actions need confirmation;
  handoff, delegation, and audit are explicit when configured.

Pling is not a general browser automation agent and does not replace backend
authorization. Declaring a capability does not grant permission to execute it.

## Packages

| Package | Responsibility |
| --- | --- |
| `@plingjs/core` | Framework-neutral registry, policy, execution, and evidence primitives |
| `@plingjs/ui` | Shared locale, message, theme, and class-name contracts |
| `@plingjs/dom` | DOM targeting, visibility, scrolling, and browser primitives |
| `@plingjs/agent` | Agent loop, context assembly, confirmation, continuity, and telemetry |
| `@plingjs/surface` | Agent Surface implementation for `describe` and `invoke` |
| `@plingjs/surface-browser` | Page-side Surface sessions, WebSocket transport, bridge, and reconnect lifecycle |
| `@plingjs/surface-gateway` | Reference Node transport and control plane for page sessions, pairing, MCP, scope, revocation, and audit |
| `@plingjs/delegation` | Delegation contracts and web-standard handlers |
| `@plingjs/continuity-http` | HTTP integration for cross-device task continuity |
| `@plingjs/server` | Node model gateway for credentials, authentication, limits, and audit |
| `@plingjs/vue` | Vue 3.5.2+ (3.x) adapter and assistant UI |
| `@plingjs/react` | React provider, hooks, and assistant UI |
| `@plingjs/vanilla` | DOM adapter for plain JavaScript and jQuery pages |
| `@plingjs/vue2` | Vue 2.7 adapter with a documented subset |

## Documentation

English is served from the root, Chinese from `/zh`:

- [Documentation](https://plingjs.dev/start/)
- [Live page collaboration (keep the connected page open)](examples/apps/todo-surface-auth/README.md)
- [Agent Surface](https://plingjs.dev/surface/)
- [Surface integration reference](https://plingjs.dev/reference/surface-protocol)

## Development

```bash
pnpm install
pnpm build
pnpm tutorial:build
pnpm dev:docs
```

Open `http://localhost:5190/`. Workspace packages resolve through their built
`dist/` directories, so run `pnpm build` once after cloning. Tutorial previews
are generated assets, so run `pnpm tutorial:build` once as well. The hosted
chapter previews use the site's model gateway: no personal provider key is
required, but interactive replies can make model requests. The homepage's
illustrated action trace makes no model request.
For local live examples, configure the model gateway as described in
[examples/GATEWAY.md](examples/GATEWAY.md).

To open a tutorial against locally packed packages, or run its deterministic
automated check:

```bash
pnpm tutorial:dev v3-03
pnpm tutorial:check v3-03
```

The local interactive tutorial renders before model setup; replies require a
configured connection. Follow that chapter's model setup notes. The automated
`tutorial:check` uses scripted replay, not a real provider.

## Repository layout

```text
packages/   framework packages; the only implementation source
examples/   public examples, including the authenticated Todo Surface app
content/    bilingual tutorial sources and the locked outline
website/    VitePress documentation site
services/   independently runnable reference services
deploy/     Generic Docker, Caddy, and self-hosting reference
skills/     reusable agent integration guides
scripts/    repository and release checks
```

## Verify a change

```bash
pnpm check
pnpm release:check
pnpm build
pnpm typecheck
pnpm test
pnpm pack:check
pnpm --filter @plingjs/website build
```

Individual packages and examples expose their own `test`, `typecheck`, and `dev`
scripts. Tutorial fixtures are checked against tarballs produced from the current
workspace, not unpublished source aliases.

## Security

Provider keys belong on the server. Do not put a model key in frontend
environment variables or a public build. Report vulnerabilities through the
private process in [SECURITY.md](SECURITY.md); do not open a public issue
containing secrets or customer data.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
