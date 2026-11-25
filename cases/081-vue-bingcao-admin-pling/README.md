# Icegrass Merchant Admin with Pling

This case compares an ordinary Vue 3 merchant workspace with the same workspace after a Pling integration. Case [080](../080-vue-bingcao-admin-baseline/) is the no-Pling baseline. Both cases use the same fictional records and business rules; neither calls the real Icegrass service.

## Run locally

Start the integrated case:

```bash
pnpm --filter @plingjs/case-081-vue-bingcao-admin-pling dev
```

Open <http://127.0.0.1:5261/demo/?lang=zh>. Use the button in the page header to compare the Pling version with the baseline mode. Both modes in this case share the same localStorage workspace. The standalone baseline runs separately at <http://127.0.0.1:5260/demo/?lang=zh>.

The assistant uses the local example gateway at `127.0.0.1:5192`. It reads server credentials from the repository's `.llm` file, or from `examples/.env.local` when `.llm` is unavailable. Keep those credentials out of commits. The browser receives only the same-origin `/api/agent/v1` URL and model name.

## What the case covers

The business page remains the ordinary merchant application. Pling adds a side conversation that can understand a request, ask for missing information, resolve names against current records, explain what it will change, request approval, call the existing business service, and navigate to the relevant page.

The integrated case defines five task goals and 13 business actions for:

- creating a course and changing future course defaults;
- checking teacher availability and scheduling a group lesson;
- opening private lesson availability and booking a student;
- creating a membership-card template, issuing a card, and activating a deferred card;
- finding a student and inspecting membership cards.

The Pling component does not implement a second business layer. Its actions call the same `src/domain/mock-api.ts` used by the page. That service still owns validation, conflict checks, localStorage persistence, and business results. Writes require Pling's confirmation gate, and the page refreshes after a successful mutation.

## Integration map

| File | Responsibility |
| --- | --- |
| `demo/main.ts` | Installs `@plingjs/vue` and sets the demo turn limit. |
| `demo/App.vue` | Mounts the assistant beside the existing workspace, passes current data, and handles navigation and refresh events. |
| `src/components/IntegratedAgent.vue` | Declares the task goals, bounded state, human-readable lookups, action contracts, confirmation policy, and task-aware navigation. |
| `src/domain/mock-api.ts` | Unchanged from case 080; remains the only simulated business service. |
| `test/` | Covers business rules, Pling action contracts, navigation boundaries, and normal page interaction. |

The integration currently adds a 440-line Vue component for the 13 action contracts and five task goals. The main app needs 19 added lines and 3 changed lines; bootstrap and assistant layout add a small amount more. This is a measurement of the current integration, not a claim that every production app needs exactly this amount of code. See [the integration review](docs/INTEGRATION-REVIEW.md) for the file-level comparison and observed gaps.

## Validation

```bash
pnpm --filter @plingjs/case-081-vue-bingcao-admin-pling test
pnpm --filter @plingjs/case-081-vue-bingcao-admin-pling typecheck
pnpm --filter @plingjs/case-081-vue-bingcao-admin-pling build
```

The case currently has 21 passing tests. A live card workflow has also been verified: create a stored-value template, issue it to the uniquely matched student, then read the student's cards to confirm balance and pending activation. Test data was restored afterwards. Read [the tutorial](docs/TUTORIAL.md) for workflows and limitations, and [the real-product review](docs/REAL-PRODUCT-REVIEW.md) for the Icegrass page observations this simulation is based on.
