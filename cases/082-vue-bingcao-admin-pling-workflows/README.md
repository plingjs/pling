# Icegrass Merchant Admin: Visible Workflows

Case 082 extends the Pling integration experiment in [case 081](../081-vue-bingcao-admin-pling/). It gives the simulated merchant app separate course list, detail, create, and edit screens. Supporting create and booking actions open dialogs from their record lists. After an Agent write, the app opens the affected record or refreshed list so the result is visible.

This is a fictional local application. It does not connect to the real Icegrass service. Its mock business API is copied forward unchanged; requests use a short `setTimeout` delay and persist to `localStorage`.

## Run locally

```bash
pnpm --filter @plingjs/case-082-vue-bingcao-admin-pling-workflows dev
```

Open <http://127.0.0.1:5262/demo/?lang=zh>. Use the header control to switch between the ordinary app and the Pling-integrated app. Both modes on this origin share the same local workspace. The assistant uses the example gateway at `127.0.0.1:5192`; model credentials stay on the server.

## What to try

In the course list, open a course, edit it, or choose **Create course**. The editor is a separate page. Saving opens the course detail screen; return to the list to see the record there. The Pling assistant follows the same result path after creating or updating a course.

Teacher creation, group scheduling, private availability and booking, card template creation, and card issuance start from their list pages in dialogs. Once saved, the dialog closes and the affected list refreshes. Card records include pending activation. When Pling activates a card, the app opens that student's card view.

Try asking the assistant to create a course, schedule one lesson or a repeating series, find a student by name, or issue a membership card. A read-only student lookup calls the same narrow business API as the page and does not need to navigate away. Writes still pass through Pling confirmation and the existing mock business service.

For relative dates, the example supplies the current time and the shop timezone (`Asia/Shanghai`) to every model request. Ask for “the next three Tuesdays at 13:00” to see Pling calculate dates, preview conflicts, and request confirmation before creating the series. The mock service recalculates and validates the dates when it writes.

On the teacher list, the **Add teacher** button is declared as a locate-only target. Ask “Where do I add a teacher?” and the assistant highlights the button; it cannot click the button through this declaration.

## Integration boundary

The original business API and its validation remain the source of truth. Pling adds task interpretation, bounded lookups, confirmation, and result navigation. The app handles view state: opening a newly created course, refreshing lists, and showing the selected student's updated cards. These are UI presentation events; they do not add a second business API.

See [the Chinese tutorial](docs/TUTORIAL.md), [integration review](docs/INTEGRATION-REVIEW.md), and [real product review](docs/REAL-PRODUCT-REVIEW.md) for the workflow details, measured integration changes, and limits.

## Validation

```bash
pnpm --filter @plingjs/case-082-vue-bingcao-admin-pling-workflows test
pnpm --filter @plingjs/case-082-vue-bingcao-admin-pling-workflows typecheck
pnpm --filter @plingjs/case-082-vue-bingcao-admin-pling-workflows build
```
