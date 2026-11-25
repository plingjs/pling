---
id: C-08
title: Connecting external agents
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Connecting external agents

An external agent should use the page's declared business capabilities, not learn a second set of page-specific selectors. Pling keeps the business page in control: the page exposes a bounded capability set, a gateway authenticates and forwards the external request, and the page's existing executor handles it.

In the current reference setup, the gateway connects an MCP client to a page the user already has open:

```text
Signed-in user → business backend → page session → open browser page
                                         ↑ WebSocket
Agent runtime → MCP over HTTPS → Surface gateway
```

The gateway is a transport and session boundary. It does not run the Agent's model, choose business actions, or replace the application's authorization checks.

## The connection flow

The `@plingjs/surface-gateway` reference implementation follows this sequence:

1. The application backend verifies the signed-in user and creates a page session with an explicit capability scope and expiry.
2. The page receives that page session and opens a WebSocket connection to the gateway.
3. The page asks the gateway for a one-time pairing code. The code is shown to the user, who gives it to their Agent client.
4. The Agent claims the code and receives a scoped Agent token and MCP endpoint.
5. The Agent calls `pling_surface_describe` to read the current page capabilities and bounded context, then `pling_surface_invoke` to request one declared action.
6. The gateway forwards the Surface envelope to the page. The page validates it and calls the existing executor. If a human confirmation is required, the user approves in the business page; the Agent can check the pending call's status but cannot approve its own request.

The current reference defaults are 24 hours for page and Agent sessions and 2 minutes for a pairing code; tenant configuration can lower the session limits. These are implementation defaults, not a production recommendation. Set expiry to match the task and threat model. See the gateway README for the configuration contract.

## What each part owns

| Part | Owns | Does not own |
| --- | --- | --- |
| Business page | Declares selected capabilities and runs its existing executor | Agent identity or final business authorization |
| Surface runtime | Projects the page contract and checks the effective capability scope | User login, network transport, or a second business implementation |
| Gateway | Authenticates or pairs clients and forwards messages | Model reasoning or record-level permissions |
| Application backend | Verifies the user and authorizes each business operation | The external agent's plan |
| Agent host | Uses its model to interpret the request and choose a declared capability | Permission to exceed the page session or backend authority |

An exposed capability is only a callable route through the page. The business backend must still authorize each record-level operation. A valid Agent token does not grant access to records or actions that the user's application session cannot use.

## Reuse the page's existing operations

The page and its in-page assistant can use the same action declarations and business handlers. Surface adds an external protocol boundary; it should not reimplement handlers or create a parallel permission system. In a reference gateway setup, the application's backend authenticates the signed-in user and creates a page session. The page connects to the gateway; the external agent receives a separate, scoped session after the user authorizes the connection.

The page's exposure list is the maximum capability set for that connection. The agent session can narrow it further. Keep the list explicit, especially for writes and destructive actions. Never build a verified session from a `userId` supplied by an external agent. For package-level setup, continue with [Expose capabilities to external agents](/operations/expose-capabilities-to-external-agents) or [Build an external agent client](/surface/build-an-external-agent-client).

`describe` reports what is available now. It does not promise that a later invocation will succeed: the page may change, a target can disappear, confirmation may be declined, or the backend may reject the transaction. The executor and backend must recheck current state when `invoke` arrives.

## MCP is one binding, not the page contract

The Surface kernel uses two methods: `describe` and `invoke`. The reference gateway maps them to MCP tools named `pling_surface_describe` and `pling_surface_invoke`, with an additional status tool for calls waiting on human approval. Another transport can carry the same Surface messages, but it still needs its own authentication, expiry, revocation, rate limiting, replay protection, and audit design.

Do not send an unauthenticated `userId` in the request body, expose a provider key to the page, or add generic `click(selector)` / `eval` tools. A gateway that forwards arbitrary browser commands has abandoned the capability boundary.

## What the reference gateway does not provide

`@plingjs/surface-gateway` is a reference Node implementation, not a hosted multi-tenant service. Its default session stores are in memory. A production deployment must connect durable storage, per-tenant identity and admin credentials, shared rate limits, audit retention, and approval records to the application's own backend. The application must also terminate TLS and restrict allowed page origins.

The gateway cannot prevent an agent with direct CDP access from controlling the browser outside the declared Surface path. Its value is a narrower, more understandable, and auditable route for clients that use the contract.

## Continue with a working example

- Open the [external-agent example](/examples/external-agent-surface) to see the page, gateway, and MCP client together.
- Read the [`@plingjs/surface-gateway` README](https://github.com/plingjs/pling/tree/main/packages/surface-gateway) for setup and current limits.
- Use [Surface basics: describe and invoke](/surface/surface-basics-describe-and-invoke) to inspect the protocol calls.
- Use [Expose capabilities to external agents](/operations/expose-capabilities-to-external-agents) for the application-side integration steps.
