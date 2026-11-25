# Pling · Page Intelligence

Pling is an open capability layer for web applications. It lets a page declare what an agent may inspect and do, then executes those operations through the application's own controls and business logic. The page remains the source of truth for validation, authorization, and state.

Pling is not a browser agent, a replacement for backend APIs, or a general-purpose click layer. It provides a bounded, auditable interface between a web application and an agent runtime. An action being visible never means it is authorized.

> Status: `0.1.0-alpha.11`. The package APIs and the Surface protocol may change. See [releases and support](https://plingjs.dev/releases/) before relying on a production deployment.

## What the framework provides

- **Declared capabilities.** Framework adapters expose named actions, records, regions, and read-only state instead of asking an agent to guess selectors.
- **Page-native execution.** An agent action runs through the same handler a person uses, including validation and confirmation gates.
- **Bounded context.** The model receives only the records, fields, regions, and view state needed for the current task.
- **Human authority.** Confirmation, handoff, delegated access, and audit remain explicit boundaries rather than model decisions.
- **An external-agent contract.** `pling.surface/0.1` defines `describe` and `invoke` for controlled access from an agent outside the page.

## Packages

| Package | Responsibility |
| --- | --- |
| `@plingjs/core` | Framework-neutral registry, policy, execution, and evidence primitives |
| `@plingjs/dom` | DOM targeting, visibility, scrolling, projection, and browser primitives |
| `@plingjs/agent` | Agent loop, context assembly, tools, confirmation, continuity contracts, and telemetry |
| `@plingjs/surface` | Agent Surface projection and the `describe` / `invoke` protocol boundary |
| `@plingjs/server` | Node gateway for model access, credentials, authentication, limits, and audit |
| `@plingjs/vue` | Vue 3 adapter and assistant UI |
| `@plingjs/react` | React provider, hooks, and assistant UI |
| `@plingjs/vanilla` | DOM adapter for plain JavaScript and jQuery pages |
| `@plingjs/vue2` | Vue 2.7 adapter with a documented subset |

Optional integration packages cover delegated credentials and remote continuity. They define contracts and web-standard handlers; storage, identity, and production infrastructure remain the host application's responsibility.

## Start here

The documentation is English at the root and Chinese under `/zh`:

- [Documentation](https://plingjs.dev/start/)
- [Vue quick start](https://plingjs.dev/vue/quick-start-add-pling-to-a-vue-app)
- [React quick start](https://plingjs.dev/react/quick-start-add-pling-to-a-react-app)
- [Vanilla JavaScript and jQuery](https://plingjs.dev/vanilla/)
- [Agent Surface](https://plingjs.dev/surface/)
- [Specification 0.1](https://plingjs.dev/spec/0.1/)

For a local checkout:

```bash
pnpm install
pnpm dev:docs
```

The per-chapter previews under `/demos/tutorials/` are generated artifacts. On a fresh
checkout, run `pnpm tutorial:build` once before starting the docs site; `pnpm dev:docs`
then serves those previews through the examples server.

Open `http://localhost:5190/`. The examples use a deterministic scripted model, so the first tour does not require a provider key. To run an individual tutorial fixture against locally packed release artifacts:

```bash
pnpm tutorial:dev v3-03
pnpm tutorial:check v3-03
```

## Repository layout

```text
packages/   framework packages; the only source of runtime implementation
cases/      internal implementation evidence and regression cases
examples/   public examples used by the documentation site
content/    bilingual tutorial sources and the locked outline
website/    VitePress documentation site
services/   independently runnable reference services
deploy/     deployment topology for the official site
archive/    frozen historical snapshots, kept read-only
docs/       internal design notes and the case index
```

Framework code belongs in `packages/`; business cases must not carry a private copy of the framework. The boundary rules and validation commands are documented in [AGENTS.md](AGENTS.md).

## Verify a change

```bash
pnpm check
pnpm typecheck
pnpm test
pnpm pack:check
pnpm release:check
pnpm --filter @plingjs/website build
```

Individual packages and cases expose their own `test`, `typecheck`, and `dev` scripts. Tutorial fixtures are checked against tarballs produced from the current workspace, not against unpublished source aliases.

## Security

Provider keys belong on the server. Do not place a model key in frontend environment variables or a public build. The documentation describes same-origin gateways, confirmation, delegation, and the limits of page-side enforcement. Report vulnerabilities through the private process in [SECURITY.md](SECURITY.md); do not open a public issue containing secrets or customer data.

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
