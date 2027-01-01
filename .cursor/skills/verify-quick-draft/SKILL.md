---
name: verify-quick-draft
description: Check the quick draft form, and which Manage Events screen is open, against a TLA+ model. Use when a change touches DraftEventModal, manageEventsSurface.ts, or handleCreateDraft, handleUpdateDraft or handleDelete in manage-events.tsx.
---

# Verify quick drafts and the open screen

`QuickDraft.tla` models which screen is open on the Manage Events page and what an officer has typed in the quick draft form. TLC checks every order of clicks and server answers. The test then drives the real page over the real event mutations.

## Properties

| Property | What it promises | Harm when it breaks | On this commit |
| --- | --- | --- | --- |
| `FailedSaveKeepsTypedWork` | When saving a draft fails, the officer still has what they typed. | The form has closed, so the officer types the event again. | Breaks |
| `LateSaveLeavesOtherFormsOpen` | A save that finishes never closes a form that was opened after it. | The next draft closes while the officer is typing, and its details are gone. | Breaks |
| `ConvertedEditsAreNotDroppedSilently` | Edits carried into the event request form are not dropped without asking. | An officer who converts a draft and cancels loses their edits. | Breaks |
| `CancelAsksFirst` | Cancel asks before it drops typed work. | One wrong click deletes typed work. | Holds |
| `DeleteClosesOnlyItsEvent` | A delete that finishes closes only the event it deleted. | The event the officer is reading closes. | Holds |

## Covered code

All paths are under `apps/dashboard/`.

- `src/components/manage-events/modals/DraftEventModal.tsx`: `handleSubmit`, `handleClose`, `updateField`, the Convert button
- `src/lib/manage-events/manageEventsSurface.ts`: `transitionSurface`
- `src/routes/_dashboard/manage-events.tsx`: `handleCreateDraft`, `handleUpdateDraft`, `handleDelete`, and the props of `DraftEventModal`
- `src/components/manage-events/modals/EventRequestWizardModal.tsx`: `requestClose` and `isDirty`, for a form that was converted
- `src/hooks/useUnsavedChangesGuard.ts`: `confirmDiscard`

Sync commit: `3d971db6c1887c86a2795c87e09959870b965a9b` with [#161](https://github.com/IEEE-at-UC-San-Diego/ieeeatucsd-org/pull/161) applied. The model was last confirmed against the code in that state. From the repo root, list what changed since:

```bash
git log --oneline 3d971db6..HEAD -- \
  apps/dashboard/src/components/manage-events/modals/DraftEventModal.tsx \
  apps/dashboard/src/lib/manage-events/manageEventsSurface.ts \
  apps/dashboard/src/routes/_dashboard/manage-events.tsx \
  apps/dashboard/src/components/manage-events/modals/EventRequestWizardModal.tsx \
  apps/dashboard/src/hooks/useUnsavedChangesGuard.ts
```

Your change touches the verified code when it edits one of these functions, moves one of them, or adds another writer of the same state.

## Run the check

```bash
node tools/tla-check/check.mjs .cursor/skills/verify-quick-draft
```

It takes about 10 seconds. It needs Java 11 or later and `pnpm install`. The first run downloads TLC 1.7.4 and checks its sha256.

- Exit 0: every result matches `checks.json`. The holding properties hold, each known finding still breaks, and each broken variant breaks its property.
- Exit 1: a result differs. Lines marked `FAIL` and failed tests say which.
- Exit 2: the check did not run. The message says what is missing.

Read every result with the pstack `/statechart` skill. Give it `QuickDraft.tla`, `chart.cfg`, which leaves out deletes, and `chart-view.mjs`, which holds the labels.

## Tell a bug from a modelling error

**A test under "takes the model's steps" fails.** The code no longer does what the model says. The test name says which screen or question changed. If you did not mean to change that behavior, it is a bug in your change. If you did, update the model.

**A property breaks that used to hold.** The output lists the steps. Replay them in `real-code.test`, one call for each step. If every step happens, the code has a bug. Report it, and leave the property as it is. If a step cannot happen, the model is wrong. Fix that action.

**A known finding's test fails.** Either you fixed the finding or its steps changed. See the next section.

## Update the check after an intended change

1. Change the action in the model that names the changed function. One action is one click or one answer from Convex. Keep it that way.
2. Change `real-code.test` so that it checks the new step on the real code.
3. Give each holding property a broken variant in `checks.json`. The check refuses to run without one.
4. When you fix a finding, set its repair constant to `TRUE` in every `.cfg` file. Here that is `KeepFormUntilSaved`, `CloseOwnFormOnly`, `CarryUnsavedEdits`. Remove the finding from `findings`, and its constant from `repaired`. Add a broken variant that sets the constant to `FALSE`. Change its test to expect the right result.
5. Run the check again until it exits 0.
6. Move the sync commit only after you have read the covered code at the new commit and the model describes it.

If covered code landed without this check, use `/maintain-formal-verification-skill`.

## Known findings

### `FailedSaveKeepsTypedWork`

1. An officer fills in a quick draft and presses Create Draft.
2. `handleSubmit` in `DraftEventModal` calls `onSubmit` and closes the form without waiting.
3. The server refuses the save, for example because the session expired.
4. The page shows an error. The form opens empty.

### `LateSaveLeavesOtherFormsOpen`

1. An officer saves one quick draft and opens another before the save finishes.
2. They type in the second form.
3. The first save finishes. `handleCreateDraft` dispatches `close` for `draftCreate`, which closes the second form.

Two edits of stored drafts do the same through `handleUpdateDraft`.

### `ConvertedEditsAreNotDroppedSilently`

1. An officer edits a stored draft and presses Convert to Event Request.
2. The event request form takes the edits as its starting point, so it sees nothing unsaved.
3. They press Cancel. The form closes without a question, and the edits are gone.

## Scope

**Bounds.** Three draft forms and two deletes in one visit, two events. 4,212 states. A pass covers these bounds, not every size.

**Assumptions.**

- A screen covers the page, so a new one opens only from the event list.
- The model offers Convert on every draft form. The page hides it on a form opened with the **Quick Draft** button.

**Left out.** Date and time text that the form cannot read, closing the tab, the decline dialog, the week settings, and the mobile create menu.
