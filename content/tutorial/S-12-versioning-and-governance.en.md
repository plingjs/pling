---
id: S-12
title: "Surface compatibility in applications"
locale: en
source_locale: en
translation_status: source
status: drafted
---

# Surface compatibility in applications

The implemented wire version is `pling.surface/0.1`. Package and wire versions are independent; check the versions actually used by the page, gateway and client.

## Upgrade an application

- Use the existing `describe` and `invoke` methods; do not assume unsupported methods exist.
- When changing an application's capability, review its ID, input, effect, approval and result. If the meaning changes, use a distinct ID instead of silently reusing the old one.
- Test the supported path and a refused invocation, confirmation and revocation with the application and client versions you will deploy.

Check the [Surface reference](/reference/surface-protocol), [wire version compatibility](/spec/0.1/versioning-and-governance) and [safe upgrade guide](/operations/upgrade-pling-safely) before upgrading.
