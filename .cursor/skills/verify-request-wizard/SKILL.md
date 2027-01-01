---
name: verify-request-wizard
description: Check the event request form, from opening it to Submit, against a TLA+ model. Use when a change touches wizardState.ts, EventRequestWizardModal, eventRequestWizardSteps.ts, or handleCreateRequest, handleSaveRequest or handleUpdateRequest in manage-events.tsx.
---

# Verify the event request form

`RequestWizard.tla` models one visit to the event request form. TLC checks every order of clicks and server answers. The test then drives the real Manage Events page over the real event mutations.

## Properties

| Property | What it promises | Harm when it breaks | On this commit |
| --- | --- | --- | --- |
| `SubmitPassesEveryCheck` | A request is sent only after the requirements, basics and logistics checks. | Reviewers get a request with no date or location. | Holds |
| `OneRequestPerWizard` | One Submit creates one request. | The same event is in the review list twice. | Holds |
| `EditsAreNotDroppedSilently` | The form never drops edits without asking. | An officer loses typed work. | Holds |
| `FailedSubmitChangesNothing` | When Submit reports a failure, the stored request is as it was before. | An officer is told the submit failed while their edits are on the event, which may be public by then. | Breaks |

## Covered code

All paths are under `apps/dashboard/`.

- `src/hooks/wizardState.ts`: all of it
- `src/hooks/useWizard.ts`: all of it
- `src/components/manage-events/modals/EventRequestWizardModal.tsx`: `handleSubmit`, `handleSave`, `requestClose`, `resetState`, `isDirty`
- `src/components/manage-events/modals/eventRequestWizardSteps.ts`: `canProceedFromStep`, `canSaveEventRequest`
- `src/routes/_dashboard/manage-events.tsx`: `handleCreateRequest`, `handleSaveRequest`, `handleUpdateRequest`
- `convex/events.ts`: `create`, `update`, `updateStatus`

Sync commit: `3d971db6c1887c86a2795c87e09959870b965a9b` with [#161](https://github.com/IEEE-at-UC-San-Diego/ieeeatucsd-org/pull/161) applied. The model was last confirmed against the code in that state. From the repo root, list what changed since:

```bash
git log --oneline 3d971db6..HEAD -- \
  apps/dashboard/src/hooks/wizardState.ts \
  apps/dashboard/src/hooks/useWizard.ts \
  apps/dashboard/src/components/manage-events/modals/EventRequestWizardModal.tsx \
  apps/dashboard/src/components/manage-events/modals/eventRequestWizardSteps.ts \
  apps/dashboard/src/routes/_dashboard/manage-events.tsx \
  apps/dashboard/convex/events.ts
```

Your change touches the verified code when it edits one of these functions, moves one of them, or adds another writer of the same state.

## Run the check

```bash
node tools/tla-check/check.mjs .cursor/skills/verify-request-wizard
```

It takes about 10 seconds. It needs Java 11 or later and `pnpm install`. The first run downloads TLC 1.7.4 and checks its sha256.

- Exit 0: every result matches `checks.json`. The holding properties hold, each known finding still breaks, and each broken variant breaks its property.
- Exit 1: a result differs. Lines marked `FAIL` and failed tests say which.
- Exit 2: the check did not run. The message says what is missing.

Read every result with the pstack `/statechart` skill. Give it `RequestWizard.tla`, `chart-new-request.cfg` for a new request, and `chart-draft.cfg` for a stored draft, and `chart-view.mjs`, which holds the labels.

## Tell a bug from a modelling error

**A test under "takes the model's steps" fails.** The code no longer does what the model says. The test name says which step of the form changed. If you did not mean to change that behavior, it is a bug in your change. If you did, update the model.

**A property breaks that used to hold.** The output lists the steps. Replay them in `real-code.test`, one call for each step. If every step happens, the code has a bug. Report it, and leave the property as it is. If a step cannot happen, the model is wrong. Fix that action.

**A known finding's test fails.** Either you fixed the finding or its steps changed. See the next section.

## Update the check after an intended change

1. Change the action in the model that names the changed function. One action is one click or one answer from Convex. Keep it that way.
2. Change `real-code.test` so that it checks the new step on the real code.
3. Give each holding property a broken variant in `checks.json`. The check refuses to run without one.
4. When you fix a finding, set its repair constant to `TRUE` in every `.cfg` file. Here that is `SubmitInOneCall`. Remove the finding from `findings`, and its constant from `repaired`. Add a broken variant that sets the constant to `FALSE`. Change its test to expect the right result.
5. Run the check again until it exits 0.
6. Move the sync commit only after you have read the covered code at the new commit and the model describes it.

If covered code landed without this check, use `/maintain-formal-verification-skill`.

## Known findings

### `FailedSubmitChangesNothing`

1. An officer opens a stored draft, edits it, and goes to Review.
2. Another officer submits the same draft, and an admin approves and publishes it.
3. The first officer presses Submit Request. `handleUpdateRequest` calls `update`, which stores the edits.
4. It then calls `updateStatus` with `submitted`, which the server refuses.
5. The form reports a failure. The published event already shows the edits.

An expired session between the two calls does the same to a draft.

## Scope

**Bounds.** One form, 1,532 states, no limit on the number of clicks. The form opens on a new request, on a request converted from a new draft, on a stored draft, or on a stored request. A pass covers these bounds, not every size.

**Assumptions.**

- The Convex client never sends one call twice.
- `SubmitPassesEveryCheck` reads each step's check as one yes or no. The test checks the fields behind it.

**Confirmed rule.** A request started from a draft skips the requirements checkbox on purpose. Daniel confirmed this on December 31, 2026.

**Left out.** Attachments, and Submit waiting for a running upload (`verify-request-attachments`), edits made in the quick draft form before Convert (`verify-quick-draft`), closing the tab, and the back button of the browser.
