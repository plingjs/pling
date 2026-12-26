---
id: M-04
title: "Connect an external agent"
locale: en
source_locale: en
translation_status: source
status: reviewed
---

# Connect an external agent

If an in-page assistant is enough, use the existing Pling adapter. An external agent can use Agent Surface to access selected actions of an open page without a second execution engine.

## Connect using the existing implementation

1. Declare actions with the page's Vue, React or vanilla adapter and keep the application's business checks in place.
2. Create a Surface with the existing registry and executor. Limit exposure to the necessary capabilities.
3. Have the backend verify the user and create a scoped page session. Configure the Surface gateway to connect the page over WebSocket and the external agent over MCP.
4. Begin with a read-only capability. Check that `describe` omits out-of-scope operations and `invoke` rejects them. Before enabling a write, verify confirmation, backend authorization, the result, and revocation.

The gateway is a reference service that the application must configure and operate. Surface is not a security sandbox for clients that already have unrestricted browser access. The backend still decides whether a business operation is permitted.

## Continue reading

- [Agent Surface guide](/surface/)
- [Describe and invoke](/surface/surface-basics-describe-and-invoke)
- [Surface API reference](/reference/surface-protocol)
- [Runnable external-agent example](/examples/external-agent-surface)
