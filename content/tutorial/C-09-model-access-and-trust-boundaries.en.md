---
id: C-09
title: Model access and trust boundaries
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Model access and trust boundaries

Pling has two different gateway paths, and they solve different problems. A **model gateway** carries requests from the in-page assistant to a model provider. A **Surface gateway** carries capability requests from an external agent to a page the user has open. Neither gateway should be mistaken for the application's business authorization layer.

```text
In-page assistant:  Browser → model gateway → model provider
External agent:     Agent host → Surface gateway → open page → business backend
```

The first path protects model credentials and controls model use. The second authenticates an external caller and delivers a scoped page action. An external agent usually uses the model configured in its own host; the Pling Surface gateway does not proxy that model request.

## What crosses the model boundary

For an in-page assistant, the model request may contain the system instructions, conversation history, the current bounded page observation, and schemas for available actions. The model response may contain text and proposed tool calls. A model gateway handles both. Keeping a provider key on the server does not keep business data out of the prompt or out of the model service.

Before enabling a model connection, decide which page fields may enter the model context, which values should be masked or represented by temporary tokens, which provider receives the request, and how long the provider may retain it. See [Sensitive data and trust boundaries](/concepts/sensitive-data-and-trust-boundaries) for page-level data handling.

## Protect the provider credential

In production, the browser should call an application-controlled, usually same-origin endpoint. The server keeps the upstream key, authenticates each request, and fixes or allowlists the model. The application must add its own rate and budget controls or connect an upstream service that provides them.

`@plingjs/server` is Pling's reference Node gateway for OpenAI-compatible model requests. It can authenticate requests, pin or allowlist models, cap request-body size, pass through streaming responses, retry selected failures, and emit audit events that omit prompt and response bodies by default. The application must supply rate limiting, usage budgets, and tenant billing. The audit event also includes the `user` value returned by the application's `authorize` hook, so pass only non-sensitive identifiers. The gateway does not run the agent loop or authorize page actions.

```ts
const pling = createPling({
  agent: {
    config: {
      baseUrl: "/api/llm/v1",
      model: "app-chat",
      apiKey: "",
    },
  },
});
```

The browser key is empty because the application server adds its credential when forwarding the request. A key in a `VITE_*` variable is compiled into public browser assets. It is not protected by being called an environment variable.

## Keep page authorization on the server

A model proposes a capability call; the page runtime checks whether that action is declared, available, and subject to confirmation; the business backend makes the final decision for the current user and record. A valid model request or a successful gateway response does not authorize a transaction.

For an external agent, the model may be outside the application entirely. The Surface gateway verifies its delegated session and enforces the allowed capability scope, while the business backend still checks ownership, roles, current state, and transaction rules. Do not send the external agent's provider key through the Pling gateway unless the product has a separate, explicit credential design for that purpose.

## Separate the controls

| Risk | Control to put in the right layer |
| --- | --- |
| Provider key appears in browser assets | Keep it in the model gateway's server environment |
| Unauthenticated users consume model capacity | Authenticate requests; implement per-user or per-tenant rate and spending limits in the application or an upstream service |
| Client selects an unapproved model or upstream | Pin the model or allowlist models; keep the upstream URL server-side |
| Sensitive page data enters the prompt | Bound and redact the page projection before the request leaves the browser |
| Model proposes an unauthorized write | Require a declared capability and enforce the business rule in the backend |
| Prompt or response is copied into logs | Keep body capture disabled; audit request metadata instead |

No single gateway solves all six risks. Credential protection, model policy, data minimization, action confirmation, and business authorization are separate controls.

## Choose the right path

- Use a direct provider connection only for local development with a short-lived key and non-sensitive data.
- Use a model gateway when the application provides the in-page assistant and must control its provider credential, model choice, and request identity. Add budget controls in the application or an upstream service.
- Use a Surface gateway when a user's external Agent needs to operate a page through declared Pling capabilities.
- Use both when the product has both an in-page assistant and external Agent integrations; keep their credentials, routes, and audit policies distinct.

For implementation details, follow [Connect a model gateway](/operations/connect-a-model-gateway). For external agents, see [Connecting external agents](/concepts/connecting-external-agents). For exact model gateway options, use the [Node gateway reference](/reference/node-gateway).
