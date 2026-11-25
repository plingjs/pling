# Icegrass Studio Admin: baseline and Pling retrofit

This case recreates a small, realistic class-booking merchant workspace inspired by the Icegrass Studio admin product. It includes a normal baseline and a Pling-integrated version that share the same business UI, mock service, and browser data.

The initial implementation used the product's accessible menu vocabulary. A browser review on November 10, 2026 examined courses, group scheduling, teachers, students, card templates, and private availability. It found material differences: this case is a simplified business simulation, not a faithful product replica. In particular, real private scheduling separates teacher availability from student bookings; this case creates a capacity-one lesson. See [the review](docs/REAL-PRODUCT-REVIEW.md) for observed workflows and gaps. This case does not call the real product's APIs or modify shop data.

## What is included

- Course management: create and publish a course with a teacher, membership-card template, difficulty, duration, price, and introduction.
- Group and private lesson scheduling, including teacher-overlap checks.
- Teacher records, student search, membership-card lookup, card templates, bookings, no-show records, and a read-only shop profile.
- A baseline at `?mode=baseline` with no assistant or Pling actions.
- The integrated version at the root URL with the same screens and shared data, plus the Pling assistant.
- A simulated backend: every request waits through `setTimeout`; mutations persist to `localStorage`.

The initial data is fictional. Reset it with **恢复初始数据** in the page footer.

## Run locally

```bash
pnpm --filter @plingjs/case-079-vue-bingcao-admin dev
```

- Integrated: <http://127.0.0.1:5258/demo/?lang=zh>
- Baseline: <http://127.0.0.1:5258/demo/?mode=baseline&lang=zh>

The dev helper starts the repository's local model gateway on port `5192` when it is configured. The business screens still work if the model gateway is unavailable; only natural-language chat needs that gateway and the local `.llm` configuration. No model credential is stored in this case or sent to the browser.

The two versions share `pling:bingcao-admin:workspace:v1` in `localStorage`, so changes made in one version appear in the other.

## Pling integration

The baseline business components do not import Pling. The retrofit is concentrated in:

- `demo/main.ts`: conditionally installs `createPling()` for the integrated version.
- `src/components/IntegratedAgent.vue`: exposes a small read model, four task goals, and seven narrow business actions.
- `src/domain/mock-api.ts`: business validation stays in the app service, not in the assistant.

The assistant can find students by name or phone suffix, resolve membership-card questions without asking the user for database IDs, create courses, add teachers, check teacher availability, and schedule group or one-to-one private lessons. Group scheduling cannot select private courses; private scheduling fixes capacity at one. Student results use masked phone numbers. Ambiguous names stop for clarification. Write actions require confirmation, and the mock API rechecks business rules at execution time.

## Checks

```bash
pnpm --filter @plingjs/case-079-vue-bingcao-admin test
pnpm --filter @plingjs/case-079-vue-bingcao-admin typecheck
pnpm --filter @plingjs/case-079-vue-bingcao-admin build
```

Tests cover persistence, duplicate-name lookup, phone-suffix lookup, schedule conflicts, validation, and reset behavior. These are deterministic business and integration-contract checks; they do not claim to measure live-model success rates.

## Scope and limitations

- This is a local frontend case with fictional seed data, not a production merchant system.
- There is no authentication, multi-tenant isolation, real card issuance, SMS service, payment channel, teacher attendance, or backend persistence.
- Booking records are read-only in this version; it does not issue or deduct membership cards.
- The browser review identified missing course defaults, membership-card rules, route transitions, and teacher-availability workflows. Passing the current tests verifies the simplified model only.
