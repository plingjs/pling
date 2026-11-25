---
id: C-12
title: Versioning and compatibility
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Versioning and compatibility

A Pling application can depend on several contracts at once. Updating a package does not automatically update the Surface protocol, data already saved in the browser, or the business actions that an application exposes. Record each version separately so a successful package install is not mistaken for end-to-end compatibility.

## Four version axes

| What is versioned | Example | What it affects |
| --- | --- | --- |
| Package | `@plingjs/vue` release | JavaScript APIs, adapter behavior, and its dependency set |
| Surface protocol | `pling.surface/0.1` | Messages exchanged by the page and an external Agent client |
| Persisted format | A continuity checkpoint version | Whether data written by an older runtime can be resumed |
| Application capability | `orders.update_note` | The operation and input contract an application exposes |

These axes move independently. A package may add a helper without changing the protocol. A protocol-compatible release may still change how a page action behaves. A persisted checkpoint can become unreadable even when the package and protocol versions match.

Pling packages are currently prerelease. Pin the versions used by an application and review the release notes for the full dependency set. Do not infer protocol stability from a package version, or package stability from a protocol version.

## What to check when one axis changes

| Change | Compatibility question |
| --- | --- |
| Package | Do the exported APIs, framework requirements, and defaults still match the application? |
| Protocol | Can the deployed page and external client still exchange the same messages? |
| Persisted format | Can the new runtime validate, migrate, or safely discard the old data? |
| Capability | Do existing Agent clients still send valid arguments and expect the same business effect? |

Keep capability ids stable while their business meaning stays the same. If the meaning or required inputs change incompatibly, introduce a new contract or a migration path; silently changing an existing id can break clients even when the application still compiles.

## Keep detailed rules in the right reference

This page explains which contracts can change independently. The [Surface versioning specification](/spec/0.1/versioning-and-governance) defines protocol compatibility rules. The [safe upgrade guide](/operations/upgrade-pling-safely) gives a rollout and rollback sequence. Use those when planning a real release rather than duplicating their full checklists here.
