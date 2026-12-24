---
id: SPEC-10
title: "Wire version compatibility"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Wire version compatibility

Pling currently implements the wire identifier `pling.surface/0.1`. This page describes the implemented version check, not a policy for future versions.

## Version check

`surface.handle()` checks the request protocol against `SURFACE_PROTOCOL`. An unsupported value returns `ok: false` with `PROTOCOL_VERSION_UNSUPPORTED` rather than executing the request. The package version does not imply support for another wire version.

## Check compatibility before upgrading

Verify the installed packages and the application-specific capability IDs, inputs, session scope, confirmation behavior and returned errors. Use the [Surface API reference](/reference/surface-protocol) and [upgrade guide](/operations/upgrade-pling-safely). Test rejected as well as successful calls; a client must not interpret a failure as success.
