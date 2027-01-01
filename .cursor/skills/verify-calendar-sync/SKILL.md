---
name: verify-calendar-sync
description: Check the hourly Google Calendar sync against a TLA+ model of officers who publish, cancel and delete events while it runs. Use when a change touches runGoogleCalendarSync, syncCalendar, the googleCalendarDeletionQueue table, googleCalendarQueries.ts, or the code in events.ts and internalEvents.ts that queues removals.
---

# Verify the Google Calendar sync

`GoogleCalendarSync.tla` models the hourly sync. TLC checks every order of its calls with officers who publish, cancel and delete events between them. The test then runs the real `scheduledSync` against in-memory tables and a fake Google, and edits events between its calls.

## Properties

| Property | What it promises | Harm when it breaks | On this commit |
| --- | --- | --- | --- |
| `CancelledEventHasRemovalQueued` | A cancelled event still shown in Google always has a removal waiting. | A cancelled event stays on the public calendar for good. | Breaks |
| `AlreadyDeletedCopyNeverFailsSync` | A copy that Google already removed never fails a run. | Every later sync fails, so no cancelled event leaves the calendars. | Breaks |
| `LiveEventsAreShownAfterSync` | After a successful run, every event it read that is still live is shown. | A published event is missing from the calendar. | Holds |
| `RemovalWaitsForGoogle` | A removal leaves the queue only after Google removed the copy, unless the run read the event as live. | A failed delete is never tried again. | Holds |
| `InternalEventsStayPrivate` | An internal event never reaches the public calendar. | The public sees an officer meeting. | Holds |

## Covered code

All paths are under `apps/dashboard/`.

- `convex/googleCalendar.ts`: `runGoogleCalendarSync`, `syncCalendar`, `createOrUpdateGoogleEvent`, `deleteGoogleEvent`, `selectGoogleCalendarDeletionsForSync`, `processQueuedGoogleCalendarDeletions`
- `convex/googleCalendarQueries.ts`: all of it
- `convex/googleCalendarIds.ts`: `generateGoogleCalendarEventId`
- `convex/events.ts`: `update`, `updateStatus`, `remove`, `enqueuePublishedEventGoogleCalendarDeletion`
- `convex/internalEvents.ts`: `create`, `remove`
- `convex/crons.ts`: the hourly `scheduledSync`

Sync commit: `3d971db6c1887c86a2795c87e09959870b965a9b`. The model was last confirmed against the code at this commit. From the repo root, list what changed since:

```bash
git log --oneline 3d971db6..HEAD -- \
  apps/dashboard/convex/googleCalendar.ts \
  apps/dashboard/convex/googleCalendarQueries.ts \
  apps/dashboard/convex/googleCalendarIds.ts \
  apps/dashboard/convex/events.ts \
  apps/dashboard/convex/internalEvents.ts \
  apps/dashboard/convex/crons.ts
```

Your change touches the verified code when it edits one of these functions, moves one of them, or adds another writer of the same state.

## Run the check

```bash
node tools/tla-check/check.mjs .cursor/skills/verify-calendar-sync
```

It takes about 6 seconds. It needs Java 11 or later and `pnpm install`. The first run downloads TLC 1.7.4 and checks its sha256.

- Exit 0: every result matches `checks.json`. The holding properties hold, each known finding still breaks, and each broken variant breaks its property.
- Exit 1: a result differs. Lines marked `FAIL` and failed tests say which.
- Exit 2: the check did not run. The message says what is missing.

Read every result with the pstack `/statechart` skill. Give it `GoogleCalendarSync.tla`, `chart.cfg`, which draws one event, and `chart-view.mjs`, which holds the labels.

## Tell a bug from a modelling error

**A test under "takes the model's steps" fails.** The code no longer does what the model says. `calls Convex and Google in the model's order` prints the real call order next to the model's. If you did not mean to change that behavior, it is a bug in your change. If you did, update the model.

**A property breaks that used to hold.** The output lists the steps. Replay them in `real-code.test`, one call for each step. If every step happens, the code has a bug. Report it, and leave the property as it is. If a step cannot happen, the model is wrong. Fix that action.

**A known finding's test fails.** Either you fixed the finding or its steps changed. See the next section.

## Update the check after an intended change

1. Change the action in the model that names the changed function. One action is one Convex query, one Convex mutation or one Google request. Keep it that way.
2. Change `real-code.test` so that it checks the new step on the real code.
3. Give each holding property a broken variant in `checks.json`. The check refuses to run without one.
4. When you fix a finding, set its repair constant to `TRUE` in every `.cfg` file. Here that is `KeepRemovedWhileClearing`, `AcceptAlreadyDeleted`. Remove the finding from `findings`, and its constant from `repaired`. Add a broken variant that sets the constant to `FALSE`. Change its test to expect the right result.
5. Run the check again until it exits 0.
6. Move the sync commit only after you have read the covered code at the new commit and the model describes it.

If covered code landed without this check, use `/maintain-formal-verification-skill`.

## Known findings

### `CancelledEventHasRemovalQueued`

1. The sync starts and reads an event as published.
2. An officer unpublishes or deletes the event. `enqueuePublishedEventGoogleCalendarDeletion` queues its removal.
3. The sync writes the event to Google.
4. `selectGoogleCalendarDeletionsForSync` skips the removal, because this run read the event as published.
5. `clearDeletionQueue` drops the removal with the rest. No later sync removes the event.

### `AlreadyDeletedCopyNeverFailsSync`

1. An officer cancels an event. The sync deletes its private copy.
2. Google fails on the public copy. The run throws before `clearDeletionQueue`, so both removals stay queued.
3. The next sync asks Google to delete the private copy again. Google answers 410.
4. `deleteGoogleEvent` accepts 404 but not 410, so the run throws. Every later sync does the same.

It also happens without a Google failure. Cancel an event, let a sync run, then publish and cancel it again before the next one.

## Scope

**Bounds.** Two request events, one internal event, four edits, three syncs and one Google failure. 58,806 states. A pass covers these bounds, not every size.

**Assumptions.**

- One sync runs at a time. Convex does not start a scheduled run while the last one is going. `syncToGoogleCalendar` could overlap it, and nothing in the dashboard calls it.
- Two events never share a Google ID. On this commit they can, and the last test shows it. PR #133 changes the encoding.
- Google answers 410 for an event it already deleted, and a write to that ID brings the event back. Both come from Google's documentation. The test fakes them.

**Left out.** What an event's fields look like on Google, `syncState`, retries inside `fetchGoogleWithRetry`, and the pruning code, which is off.
