---
name: verify-event-status
description: Check every order of event status changes, in apps/dashboard/convex/events.ts and eventRequestTransition.ts, against a TLA+ model. Use when a change touches event create, update, updateStatus or remove, who may approve or publish, or what puts an event on the public list.
---

# Verify event status and the public listing

`EventStatus.tla` models one row of the `events` table. A published event has the status `completed`. TLC checks every order of calls by a member, a General Officer and an administrator. The test then runs the real mutations for every caller, row and call, and compares each accepted call with the model.

## Properties

| Property | What it promises | Harm when it breaks | On this commit |
| --- | --- | --- | --- |
| `ListingMatchesStatus` | The public list shows an event exactly when its status is published. | A cancelled event stays public, or a published one is missing. | Holds |
| `StatusChangeSetsListing` | An accepted status change leaves the public list matching the new status. | An officer unpublishes an event, is told it worked, and the event stays public. | Breaks |
| `OnlyAdminsDecide` | Only an Administrator or Executive Officer approves or declines a request. | An officer approves their own event. | Holds |
| `PublicOnlyAfterApproval` | A request reaches the public list only from approved, and never by a member. | An event nobody reviewed is on the website. | Holds |
| `MembersTouchOnlyTheirOpenRequests` | A member changes only their own request, and only until it is decided. | A member edits someone else's event. | Holds |
| `LeavingTheListQueuesRemoval` | Every call that takes an event off the public list queues its removal from Google Calendar. | A cancelled event stays on the calendar. | Holds |

## Covered code

All paths are under `apps/dashboard/`.

- `convex/eventRequestTransition.ts`: `transitionEventRequest`, `listingForStatus`, `storedStatus`, `REVIEW_EDGES`
- `convex/events.ts`: `create`, `update`, `updateStatus`, `remove`, `enqueuePublishedEventGoogleCalendarDeletion`

Sync commit: `3d971db6c1887c86a2795c87e09959870b965a9b`. The model was last confirmed against the code at this commit. From the repo root, list what changed since:

```bash
git log --oneline 3d971db6..HEAD -- \
  apps/dashboard/convex/eventRequestTransition.ts \
  apps/dashboard/convex/events.ts
```

Your change touches the verified code when it edits one of these functions, moves one of them, or adds another writer of the same state.

## Run the check

```bash
node tools/tla-check/check.mjs .cursor/skills/verify-event-status
```

It takes about 5 seconds. It needs Java 11 or later and `pnpm install`. The first run downloads TLC 1.7.4 and checks its sha256.

- Exit 0: every result matches `checks.json`. The holding properties hold, each known finding still breaks, and each broken variant breaks its property.
- Exit 1: a result differs. Lines marked `FAIL` and failed tests say which.
- Exit 2: the check did not run. The message says what is missing.

Read every result with the pstack `/statechart` skill. Give it `EventStatus.tla`, `chart.cfg`, and `chart-view.mjs`, which holds the labels.

## Tell a bug from a modelling error

**A test under "takes the model's steps" fails.** The code no longer does what the model says. The test prints the calls that only the code or only the model accepts. Each line gives the role, whether the caller owns the event, the call and its argument, the row before, the row after, and whether a removal was queued. A row is its status, `published` and `isDraft`. If you did not mean to change that behavior, it is a bug in your change. If you did, update the model.

**A property breaks that used to hold.** The output lists the steps. Replay them in `real-code.test`, one call for each step. If every step happens, the code has a bug. Report it, and leave the property as it is. If a step cannot happen, the model is wrong. Fix that action.

**A known finding's test fails.** Either you fixed the finding or its steps changed. See the next section.

## Update the check after an intended change

1. Change the action in the model that names the changed function. One action is one Convex mutation, because Convex commits a mutation as one transaction. Keep it that way.
2. Change `real-code.test` so that it checks the new step on the real code.
3. Give each holding property a broken variant in `checks.json`. The check refuses to run without one.
4. When you fix a finding, set its repair constant to `TRUE` in every `.cfg` file. Here that is `RelistOnSameStatus`. Remove the finding from `findings`, and its constant from `repaired`. Add a broken variant that sets the constant to `FALSE`. Change its test to expect the right result.
5. Run the check again until it exits 0.
6. Move the sync commit only after you have read the covered code at the new commit and the model describes it.

If covered code landed without this check, use `/maintain-formal-verification-skill`.

## Known findings

### `StatusChangeSetsListing`

1. Before #104, `updateStatus` stored the status without the listing. A row could be `approved` with `published: true`.
2. An admin opens that event and turns off the publish switch. `handleTogglePublish` calls `updateStatus` with `approved`.
3. `transitionEventRequest` sees the same status and changes nothing.
4. The page says "Event unpublished". The event is still on the public list.

Nobody has checked whether production still has such rows.

## Scope

**Bounds.** One row, 413 states, no limit on the number of calls. Some runs start from a row stored before #104, which is `approved` or `declined` with `published: true`. A pass covers these bounds, not every size.

**Assumptions.**

- `requireCurrentUser` names the right user and role. The test replaces it.
- An Executive Officer has the same rights as an Administrator. The test checks that.
- `ListingMatchesStatus` leaves out rows stored before #104. `StatusChangeSetsListing` covers them.

**Left out.** `updateVcoPipeline`, check-in, and the decline reason. A General Officer can publish through `create` and `update`, although the page offers that only to admins. The repo's own tests expect it, so the model allows it.
