---
id: SITE-06
title: "Releases, support matrix, and upgrades"
locale: en
source_locale: en
translation_status: source
status: reviewed
---

# Releases, support matrix, and upgrades

Pling packages use semantic versioning. The implemented Surface interface uses its own version string, so a package release may contain fixes without changing `pling.surface/0.1`.

An upgrade starts by separating those two version lines and then deciding what has to change.

## Current release line

All 14 source packages are aligned at `0.1.0`, the first release without a prerelease suffix. The npm publication is pending validation; the last verified published version is `0.1.0-alpha.12`. Use the local packed tutorial path to try the candidate. The 0.x API can evolve, and applications must validate their own production environment.

| Package | Responsibility | Current line |
| --- | --- | --- |
| `@plingjs/core` | Registry, execution, policy, and result primitives | `0.1.0` |
| `@plingjs/dom` | DOM targeting, projection, scrolling, and browser primitives | `0.1.0` |
| `@plingjs/agent` | Loop, context, tools, and continuity contracts | `0.1.0` |
| `@plingjs/surface` | Agent Surface projection and `describe` / `invoke` | `0.1.0` |
| `@plingjs/surface-browser` | Page-side Surface sessions, WebSocket transport, bridge, and reconnect lifecycle | `0.1.0` |
| `@plingjs/surface-gateway` | Node transport and control plane for page sessions, pairing, MCP, scope, revocation, and audit | `0.1.0` |
| `@plingjs/delegation` | Optional delegation credential lifecycle | `0.1.0` |
| `@plingjs/continuity-http` | Optional remote continuity over HTTP | `0.1.0` |
| `@plingjs/server` | OpenAI-compatible model gateway | `0.1.0` |
| `@plingjs/ui` | Shared interface components and styles for adapters | `0.1.0` |
| `@plingjs/vue` | Vue 3 adapter | `0.1.0` |
| `@plingjs/react` | React adapter | `0.1.0` |
| `@plingjs/vanilla` | Framework-free DOM adapter | `0.1.0` |
| `@plingjs/vue2` | Vue 2.7 adapter | `0.1.0` |

The Surface interface implemented by Pling is `pling.surface/0.1`: `describe` and `invoke`. No other methods or mandatory transport are implied.

## Support matrix

| Environment | Supported range | Practical boundary |
| --- | --- | --- |
| Vue 3 | Vue 3.5.2+ within 3.x; current source peer `^3.5.2` | Prior alpha.12 metadata allowed older versions, but its emitted component types require 3.5.2 or later |
| React | peer dependency `>=16.3` | The Hooks entry requires React 16.8+; React 16.3–16.7 use `@plingjs/react/legacy`; current source removes the Hooks shim peer conflict, but published alpha.12 retains it |
| Vue 2 | `@plingjs/vue2` supports only `^2.7.0`; 2.6 and earlier can integrate manually through `@plingjs/vanilla` | 2.6 and earlier lack the Composition API needed by state helpers, directives, and automatic cleanup |
| Vanilla JavaScript | No framework peer dependency | DOM and modern browser APIs are still required |
| Node | Repository development and gateway examples require 20+ | This is not a restriction on unrelated application servers |

Browser support is not a certification list. Repository tests include `jsdom`, strict installed-package checks and a real Chromium+MCP Todo workflow; examples target current evergreen browsers. Capabilities that depend on Shadow DOM, iframe access, Web Crypto, `EventSource`, or Web Locks inherit platform limits. Test the real browser matrix before launch, especially embedded webviews and older enterprise clients.

## Version and compatibility policy

- Patch releases should preserve documented API and protocol behaviour.
- Minor releases may add capabilities, options, or fields.
- During `0.x`, a minor release may contain a documented breaking change when a known security or correctness defect requires it.
- A breaking protocol change must use a new protocol version and include migration guidance. It cannot be hidden in patch notes.
- A deprecated API remains for at least one minor release unless it is causing active risk.
- Security fixes target the latest published release. Version 0.1 has no long-term support commitment.

## Upgrade procedure

1. Read the changelog and compare the package version and protocol version separately.
2. Update the lockfile and upgrade all `@plingjs/*` packages together so adapters and core do not run at incompatible versions.
3. Run `pnpm check`, `pnpm typecheck`, and the relevant package tests.
4. Run the framework example and your own capability regression tests.
5. Exercise an expired session, a revoked credential, and an action on a stale record.
6. After a transport change, inspect gateway request shapes, timeouts, and retry budgets.
7. Release behind a feature flag. Compare audit results before widening exposure.

For a gradual release, run the new build under the old capability scope with read-only actions first. Do not combine a wider write surface or a dangerous capability with the upgrade itself.

## Known incompatibilities and limits

- `@plingjs/vue2` does not support Vue 2.6 or earlier. Those projects can integrate manually through `@plingjs/vanilla`.
- The 0.1 protocol has no generic DOM selector or JavaScript execution escape hatch.
- Cross-origin iframe runtimes do not share in-memory objects; they require an explicit transport.
- The reference delegation and continuity packages do not provide a production database, Redis, SSO, or complete audit archive.
- In-memory adapters under `*/testing` are for tests and local reference only.
- `surface.plingjs.com` is an official demonstration endpoint, not a multi-tenant customer gateway.
- There is currently no public third-party Surface conformance suite or certification mark.

## Release records

Every release note should state package versions, protocol version, commit or artefact identifier, test commands, migration impact, and known limits. Benchmark or evaluation claims must point to a frozen task set and recorded model; they do not generalize to every site or provider.

### 0.1.0 · publication pending

- First unsuffixed source release: Vue 3.5.2+ floor, React legacy installation correction, authenticated Todo record-scope correction, and matching tutorial manifests.
- Package version changes; the implemented Surface interface remains `pling.surface/0.1`.
- Acceptance requires exact package hashes, fresh installations, a mounted Chromium + independent MCP client and BFF readback, explicit approval/denial/revocation and scoped writes, and a no-write publication recovery rehearsal. Publication and site deployment are separately recorded.

### 0.1.0-alpha.12 · 2026-12-27 (UTC+8)

- All 14 public packages were published at `0.1.0-alpha.12`; at publication both `latest` and `next` pointed to this version. The implemented Surface interface remains `pling.surface/0.1`.
- [Source commit `0655abf`](https://github.com/plingjs/pling/commit/0655abfcf28dbfd24811fef4902f4656a36656d0), [npm package](https://www.npmjs.com/package/@plingjs/core/v/0.1.0-alpha.12), and [successful release workflow](https://github.com/plingjs/pling/actions/runs/51962283282).
- The bilingual README, homepage and integration docs prioritise the existing implementation. The React tutorial matches its task capacity; a Node 24 SSE test fixture compatibility issue is fixed.
- Migration: no new framework APIs or migration steps.
- Verification: full CI, pack smoke, all 14 registry integrities and both tags, fresh frontend and backend registry installs and imports passed. The docs site and tutorial previews built successfully; this does not establish live deployment or model execution.

### 0.1.0-alpha.11 · 2026-11-22

- All 14 public packages move to `0.1.0-alpha.11`. The Surface protocol remains `pling.surface/0.1`.
- Source tag: [`v0.1.0-alpha.11`](https://github.com/plingjs/pling/tree/v0.1.0-alpha.11). The npm release includes [`@plingjs/core@0.1.0-alpha.11`](https://www.npmjs.com/package/@plingjs/core/v/0.1.0-alpha.11); all adapters and shared packages use the same version. Both `latest` and `next` point to this release.
- Adds browser-local memory and custom Skills. Memory is off by default and captures only explicit “remember” requests. Settings autosave, and a clear can be undone briefly.
- All four adapters add Personal settings and configurable greetings, quick suggestions, and the Activity tab. Existing integrations keep their behavior when these options are omitted.
- Migration impact: new APIs are optional. Existing integrations need no changes. Set a user-specific `preferencesStorageKey` before enabling memory in a shared-account application.
- Verification: package, case, and archive regressions, `pnpm build`, `pnpm pack:check`, and the website build passed. The aggregate examples typecheck still has React/Vue JSX type conflicts; individual packages and cases pass.
- Known limits: memory and Skills stay in the current browser and do not sync across browsers or devices. Alpha APIs may change.

See the [Documentation map](/roadmap) and [Upgrade Pling safely](/operations/upgrade-pling-safely) for the rest of the site and the operational procedure.
