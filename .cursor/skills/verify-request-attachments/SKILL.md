---
name: verify-request-attachments
description: Check invoice and room booking uploads in the event request form against a TLA+ model. Use when a change touches useInvoiceUpload, useRoomBookingUpload, uploadToStorage.ts, invoiceUploadState.ts, FundingSection, LogisticsSection, attachmentNotices.ts, or the uploads in EventRequestWizardModal.
---

# Verify event request attachments

`RequestAttachments.tla` models the files an officer adds to event requests. TLC checks every order of clicks, uploads and scans. The test then drives the real Manage Events page and answers each network request by hand.

## Properties

| Property | What it promises | Harm when it breaks | On this commit |
| --- | --- | --- | --- |
| `SubmittedRequestHasEveryUpload` | A submitted request carries every file whose upload was started for it. | A request is submitted without an invoice the officer attached, and nobody is told. | Holds |
| `ListedItemsStay` | Nothing leaves the list unless the officer removes it. | An invoice disappears from the request with no message. | Holds |
| `RemovedItemsStayRemoved` | An item the officer removed does not come back. | A file the officer removed is submitted. | Holds |
| `FilesStayInTheirRequest` | A file uploaded for one request never lands in another. | One event's invoice replaces the invoices of another event. | Holds |
| `FailedUploadIsShown` | While its request is open, a failed upload shows a message on every step, until the next upload of that kind starts. | An officer believes a file is attached when its upload failed. | Holds |
| `NoUploadIsSuperseded` | No upload is thrown away because another one started. | The first of two invoices is missing. | Holds |
| `ListedFilesAreStored` | A file that never reached storage is never listed. | Reviewers open an invoice with no file. | Holds |

## Covered code

All paths are under `apps/dashboard/`.

- `src/components/manage-events/wizard/useInvoiceUpload.ts`: all of it
- `src/components/manage-events/wizard/useRoomBookingUpload.ts`: all of it
- `src/components/manage-events/wizard/uploadToStorage.ts`: all of it
- `src/components/manage-events/wizard/invoiceUploadState.ts`: `invoiceUploadReducer`, `isInvoiceUploadBusy`, `invoiceFromUpload`
- `src/components/manage-events/wizard/FundingSection.tsx`: `onInvoiceFiles`, `addInvoiceManual`, `removeInvoice`
- `src/components/manage-events/wizard/LogisticsSection.tsx`: `onRoomFiles`, `removeRoomBookingFile`
- `src/components/manage-events/modals/attachmentNotices.ts`: all of it
- `src/components/manage-events/modals/EventRequestWizardModal.tsx`: `updateInvoices`, `updateRoomBookingFiles`, `invoiceUpload`, `roomBookingUpload`, `handleSubmit`, `resetState`, `isDirty`, the Submit button and the upload messages in `footer`

Sync commit: `3d971db6c1887c86a2795c87e09959870b965a9b` with [#161](https://github.com/IEEE-at-UC-San-Diego/ieeeatucsd-org/pull/161) applied. The model was last confirmed against the code in that state. From the repo root, list what changed since:

```bash
git log --oneline 3d971db6..HEAD -- \
  apps/dashboard/src/components/manage-events/wizard/useInvoiceUpload.ts \
  apps/dashboard/src/components/manage-events/wizard/useRoomBookingUpload.ts \
  apps/dashboard/src/components/manage-events/wizard/uploadToStorage.ts \
  apps/dashboard/src/components/manage-events/wizard/invoiceUploadState.ts \
  apps/dashboard/src/components/manage-events/wizard/FundingSection.tsx \
  apps/dashboard/src/components/manage-events/wizard/LogisticsSection.tsx \
  apps/dashboard/src/components/manage-events/modals/attachmentNotices.ts \
  apps/dashboard/src/components/manage-events/modals/EventRequestWizardModal.tsx
```

Your change touches the verified code when it edits one of these functions, moves one of them, or adds another writer of the same state.

## Run the check

```bash
node tools/tla-check/check.mjs .cursor/skills/verify-request-attachments
```

It takes about 27 seconds. It needs Java 11 or later and `pnpm install`. The first run downloads TLC 1.7.4 and checks its sha256.

- Exit 0: every result matches `checks.json`. All seven properties hold, and each broken variant breaks its property.
- Exit 1: a result differs. Lines marked `FAIL` and failed tests say which.
- Exit 2: the check did not run. The message says what is missing.

Read every result with the pstack `/statechart` skill. Give it `RequestAttachments.tla`, `chart.cfg`, which draws one invoice upload, and `chart-view.mjs`, which holds the labels.

## Tell a bug from a modelling error

**A test under "takes the model's steps" fails.** The code no longer does what the model says. The test name says which upload step changed, and for which kind of file. If you did not mean to change that behavior, it is a bug in your change. If you did, update the model.

**A property breaks that used to hold.** The output lists the steps. Replay them in `real-code.test`, one call for each step. If every step happens, the code has a bug. Report it, and leave the property as it is. If a step cannot happen, the model is wrong. Fix that action.

**A test under "keep every file where it belongs" fails.** The test name starts with the property. The code does again what its broken variant does, which is a bug in your change.

## Update the check after an intended change

1. Change the action in the model that names the changed function. One action is one click or one answer from the network. Keep it that way.
2. Change `real-code.test` so that it checks the new step on the real code.
3. Give each holding property a broken variant in `checks.json`. The check refuses to run without one.
4. The constants `WaitForUploads`, `AddToCurrentList`, `DropResultsOfOtherRequests` and `ShowEveryFailure` are `TRUE` in every `.cfg` file, because the code does what they say. Each one has a broken variant that sets it to `FALSE`. Keep both.
5. Run the check again until it exits 0.
6. Move the sync commit only after you have read the covered code at the new commit and the model describes it.

If covered code landed without this check, use `/maintain-formal-verification-skill`.

## Known findings

None. The first five properties broke at `3d971db6`. Each step of the form then owned its upload, so the upload outlived the step and wrote an old list. The form now owns both uploads. Cancel asks while one runs, and Discard Changes drops it.

## Scope

**Bounds.** Two uploads, two requests, and one kind of file in each run. 2,699 states. One upload of several room booking files counts as one upload. A pass covers these bounds, not every size.

**Assumptions.**

- Every upload and scan gets an answer. The model shows a request that never answers as one that is still running.
- A scan that reads nothing still adds the invoice with its file. The test checks that.

**Left out.** File type and size checks, what the scan reads, line items, and edits to an invoice's fields.
