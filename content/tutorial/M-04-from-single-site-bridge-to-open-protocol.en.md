---
id: M-04
title: From single-site bridge to open protocol
locale: en
source_locale: en
translation_status: source
status: reviewed
---

# From single-site bridge to open protocol

A page can connect one in-page assistant to its actions through a private bridge. That is often the simplest choice: one product owns both ends, and the team can change them together.

The design changes when the same page must serve clients built by other teams: a desktop agent, an MCP host, or an enterprise automation service. Each client needs the same answers: what the page can do, what information it may read, which session is calling, and what the result means. Copying a private bridge into every client creates multiple contracts to maintain.

A protocol is useful when independent implementations need to agree on those answers. It is not required just because an application has a backend or uses HTTP.

## When a bridge is enough

| Situation | A private bridge is usually enough | A shared protocol starts to help |
| --- | --- | --- |
| Clients | One first-party assistant | Several clients or independently released agents |
| Ownership | One team changes the page and caller together | Page and callers are owned by different teams or vendors |
| Compatibility | Coordinated releases are practical | Callers need a stable, versioned contract |
| Meaning | Internal function names are sufficient | Clients need shared capability, context, session, and result semantics |

If the page has one caller and no need for independent integrations, keep the bridge small. A public protocol adds versioning, compatibility, security review, and support work; those costs should solve a real integration problem.

## What a page protocol makes explicit

A page protocol gives the page and caller a shared vocabulary:

- **Capabilities:** business operations the page deliberately declares.
- **Context:** a bounded, read-only view relevant to those operations.
- **Session:** the verified user, agent, expiry, and allowed scope for this connection.
- **Result:** whether the request was understood, whether execution ran, and what the page could verify afterwards.

The protocol does not decide whether a business operation is permitted. The application backend still checks the user's role, record ownership, current state, and transaction rules. A capability declaration is not an authorization grant.

## Keep the responsibilities separate

| Part | Responsibility |
| --- | --- |
| Page application | Declares business capabilities and invokes the existing page executor |
| Surface protocol | Defines the bounded `describe` and `invoke` contract and applies its session scope |
| Transport or gateway | Authenticates the caller, delivers requests, manages connection and revocation |
| Business backend | Makes the final authorization and transaction decision |
| Agent runtime | Interprets the user's request and chooses whether to call a capability |

This division avoids building a second business API inside the page adapter. It also makes a limitation visible: if an agent can control the same browser through CDP or another lower-level channel, a page protocol cannot prevent that bypass. It can make the declared path more precise and traceable; it cannot turn the client into a trusted process.

## How Pling approaches the problem

Pling's Agent Surface is a versioned page-capability protocol. The current `pling.surface/0.1` implementation supports `describe` and `invoke`; it reuses the page's existing executor rather than introducing a second execution engine. The reference `@plingjs/surface-gateway` binds that contract to MCP over HTTPS on the agent side and a WebSocket bridge to the open page.

That is a working reference path, not a claim that the protocol is already a mature industry standard. The current version does not provide every possible lifecycle method, and one implementation alone does not prove interoperability across independent products. Treat the versioned specification and its conformance tests as the contract; treat the gateway as a reference transport that an application must still configure and operate.

## Adopt it in small steps

1. Keep existing page actions and business checks in place.
2. Create a Surface from the existing registry and executor; choose an explicit capability allowlist for the page session.
3. Have the application backend verify the signed-in user and create a page session with a defined expiry.
4. Let the page connect to the gateway; pair the external agent separately to create its scoped Agent session.
5. Start with read-only capabilities. Check that `describe` omits out-of-scope operations and that `invoke` rejects them.
6. Add one low-risk write. Verify confirmation, backend authorization, the returned result, and revocation before expanding scope.

If these steps require a second set of business handlers or a duplicate permission model, the integration boundary is in the wrong place.

## Continue reading

- Read [What is Agent Surface](/surface/) for the product boundary.
- Use the [Surface protocol reference](/reference/surface-protocol) for the current wire contract.
- Read the [0.1 specification](/spec/0.1/) for normative protocol details and maturity limits.
- Follow the [external-agent example](/examples/external-agent-surface) to see the reference gateway in a runnable application.
