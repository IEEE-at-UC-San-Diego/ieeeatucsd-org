---
name: verify-calendar-sync
description: Check the hourly Google Calendar sync against a TLA+ model of officers who publish, cancel and delete events while it runs. Use when a change touches runGoogleCalendarSync, syncCalendar, the googleCalendarDeletionQueue table, googleCalendarQueries.ts, or the code in events.ts and internalEvents.ts that queues removals.
---

# Verify the Google Calendar sync

`GoogleCalendarSync.tla` models the hourly sync. TLC checks every order of its calls with officers who publish, cancel and delete events between them. The test then runs the real `scheduledSync` against in-memory tables and a fake Google, and edits events between its calls.

## Properties

| Property | What it promises | Harm when it breaks | On this commit |
| --- | --- | --- | --- |
| `CancelledEventHasRemovalQueued` | A cancelled event still shown in Google always has a removal waiting. | A cancelled event stays on the public calendar for good. | Holds |
| `CancelledEventsLeaveWithNextSync` | An event cancelled before a run begins is off both calendars when that run succeeds. | Students show up to a cancelled event. | Holds |
| `AlreadyDeletedCopyNeverFailsSync` | A copy that Google already removed never counts as a failure. | Every later sync fails on it. | Holds |
| `FailedRemovalStopsNoOther` | When a removal fails, the run still removes every other cancelled event. | One bad removal keeps every cancelled event on the calendars. | Holds |
| `FailedRemovalFailsTheRun` | A run with a failed removal fails. | Nobody sees that a removal keeps failing. | Holds |
| `LiveEventsAreShownAfterSync` | After a successful run, every event it read that is still live is shown. | A published event is missing from the calendar. | Holds |
| `RemovalWaitsForGoogle` | A removal leaves the queue only after Google removed the copy, unless the run read the event as live. | A failed delete is never tried again. | Holds |
| `InternalEventsStayPrivate` | An internal event never reaches the public calendar. | The public sees an officer meeting. | Holds |

Three choices in the code keep the first five true. Each has a constant in the model that is `TRUE` today, and a broken variant in `checks.json` that undoes it.

- `ReadQueueBeforeEvents`: the run reads the removal queue before the events. An event that is live in the later read was published again after its removal was queued, so the run can drop that removal. A removal queued later in the run is not in the batch, so it stays for the next run.
- `AcceptAlreadyDeleted`: Google's 410 counts as done, like its 404.
- `KeepGoingAfterFailure`: the run logs a failed removal, keeps it queued, does the others, and throws at the end.

## Covered code

All paths are under `apps/dashboard/`.

- `convex/googleCalendar.ts`: `runGoogleCalendarSync`, `syncCalendar`, `createOrUpdateGoogleEvent`, `deleteGoogleEvent`, `selectGoogleCalendarDeletionsForSync`, `processQueuedGoogleCalendarDeletions`
- `convex/googleCalendarQueries.ts`: all of it
- `convex/googleCalendarIds.ts`: `generateGoogleCalendarEventId`
- `convex/events.ts`: `update`, `updateStatus`, `remove`, `enqueuePublishedEventGoogleCalendarDeletion`
- `convex/internalEvents.ts`: `create`, `remove`
- `convex/crons.ts`: the hourly `scheduledSync`

Sync commit: `b54e8d74e41abb4494e5793594eeb0e679db15a4`. The model was last confirmed against the code at this commit. From the repo root, list what changed since:

```bash
git diff --stat b54e8d74e41abb4494e5793594eeb0e679db15a4 HEAD -- \
  apps/dashboard/convex/googleCalendar.ts \
  apps/dashboard/convex/googleCalendarQueries.ts \
  apps/dashboard/convex/googleCalendarIds.ts \
  apps/dashboard/convex/events.ts \
  apps/dashboard/convex/internalEvents.ts \
  apps/dashboard/convex/crons.ts
```

If Git does not know the commit, a squash merge left it out of `main`. Run `git fetch origin refs/pull/PRNUM/head` first.

Your change touches the verified code when it edits one of these functions, moves one of them, or adds another writer of the same state.

## Run the check

```bash
node tools/tla-check/check.mjs .cursor/skills/verify-calendar-sync
```

It takes about 10 seconds. It needs Java 11 or later and `pnpm install`. The first run downloads TLC 1.7.4 and checks its sha256.

- Exit 0: every result matches `checks.json`. Every property holds, and each broken variant breaks its property.
- Exit 1: a result differs. Lines marked `FAIL` and failed tests say which.
- Exit 2: the check did not run. The message says what is missing.

Read every result with the pstack `/statechart` skill. Give it `GoogleCalendarSync.tla`, `chart.cfg`, which draws one event, and `chart-view.mjs`, which holds the labels.

## Tell a bug from a modelling error

**A test under "takes the model's steps" fails.** The code no longer does what the model says. `calls Convex and Google in the model's order` prints the real call order next to the model's. If you did not mean to change that behavior, it is a bug in your change. If you did, update the model.

**A property breaks that used to hold.** The output lists the steps. Replay them in `real-code.test`, one call for each step. If every step happens, the code has a bug. Report it, and leave the property as it is. If a step cannot happen, the model is wrong. Fix that action.

## Update the check after an intended change

1. Change the action in the model that names the changed function. One action is one Convex query, one Convex mutation or one Google request. Keep it that way.
2. Change `real-code.test` so that it checks the new step on the real code.
3. Give each holding property a broken variant in `checks.json`. The check refuses to run without one.
4. Give every new constant a value in both `.cfg` files.
5. Run the check again until it exits 0.
6. Move the sync commit only after you have read the covered code at the new commit and the model describes it.

If covered code landed without this check, use `/maintain-formal-verification-skill`.

## Scope

**Bounds.** Two request events, one internal event, four edits, three syncs and one Google failure. 122,371 states. A pass covers these bounds, not every size.

**Assumptions.**

- One sync runs at a time. Convex says it skips a scheduled run while the last one is going. `syncToGoogleCalendar` could overlap it, and nothing in the dashboard calls it.
- Two events never share a Google ID. The encoding does not guarantee it, and the last test shows two strings with one ID. PR #133 puts the chance for two real Convex IDs at about 2e-44.
- Google answers 410 for an event it already deleted, and a write to that ID brings the event back. The first comes from Google's error guide. The test fakes both. Neither was tried on a live calendar.

**Allowed, and no property forbids it.** A run that fails to list a calendar or write a copy throws before its removals. They stay queued until a run gets that far.

**Left out.** What an event's fields look like on Google, `syncState`, retries inside `fetchGoogleWithRetry`, and the pruning code, which is off.
