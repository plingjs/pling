# Icegrass Merchant Admin: Baseline Application

This is the ordinary Vue 3 merchant application used as the baseline for a later Pling retrofit. It contains no Pling package or assistant code. Its pages call the local business service directly.

The case is based on read-only browser observation of the Icegrass test shop. All records here are fictional. Requests use `setTimeout`, and mutations persist in `localStorage`. The case never calls the real shop API.

## Run locally

```bash
pnpm --filter @plingjs/case-080-vue-bingcao-admin-baseline dev
```

Open <http://127.0.0.1:5260/demo/?lang=zh>. Use **恢复初始数据** in the footer to reset the local workspace.

## Simulated workflows

- Create and edit courses with booking instructions, cover filename, deduction defaults, room, duration, capacity, minimum enrollment, cancellation window, booking windows, notification times, and visibility settings. Editing course defaults leaves previously created lessons unchanged.
- Schedule group lessons. The service rechecks teacher and room conflicts before saving.
- Add teachers with specialties, experience, introduction, and private-teacher eligibility.
- Set private-teacher availability first, then book a student into an open slot with a matching active card. Duplicate names require selecting a student candidate. Reservation does not deduct a visit.
- Create limited-count, unlimited, or stored-value card templates and issue them to students. Deferred activation starts the validity period only when the card is activated. Stored-value balance can be issued and inspected; spending is not modeled yet.
- Search students, disambiguate duplicate names with masked phone numbers, inspect cards, and review bookings and no-show records.

The observed real product has additional behavior, including a draggable weekly timetable, route-based student details, image storage, deferred card activation, attendance and card deduction, SMS rules, and payment setup. The local case models the core business decisions needed for a first Pling evaluation. See [the browser review](docs/REAL-PRODUCT-REVIEW.md).

## Validation

```bash
pnpm --filter @plingjs/case-080-vue-bingcao-admin-baseline test
pnpm --filter @plingjs/case-080-vue-bingcao-admin-baseline typecheck
pnpm --filter @plingjs/case-080-vue-bingcao-admin-baseline build
```
