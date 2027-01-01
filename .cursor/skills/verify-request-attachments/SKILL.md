---
name: verify-request-attachments
description: Check invoice and room booking uploads in the event request form against a TLA+ model. Use when a change touches useInvoiceUpload, invoiceUploadState.ts, FundingSection, LogisticsSection, or onUploadRoomBooking in EventRequestWizardModal.
---

# Verify event request attachments

`RequestAttachments.tla` models the files an officer adds to event requests. TLC checks every order of clicks, uploads and scans. The test then drives the real Manage Events page and answers each network request by hand.

## Properties

| Property | What it promises | Harm when it breaks | On this commit |
| --- | --- | --- | --- |
| `SubmittedRequestHasEveryUpload` | A submitted request carries every file whose upload was started for it. | A request is submitted without an invoice the officer attached, and nobody is told. | Breaks |
| `ListedItemsStay` | Nothing leaves the list unless the officer removes it. | An invoice disappears from the request with no message. | Breaks |
| `RemovedItemsStayRemoved` | An item the officer removed does not come back. | A file the officer removed is submitted. | Breaks |
| `FilesStayInTheirRequest` | A file uploaded for one request never lands in another. | One event's invoice replaces the invoices of another event. | Breaks |
| `FailedUploadIsShown` | While its request is open, a failed upload shows a message. | An officer believes a file is attached when its upload failed. | Breaks |
| `NoUploadIsSuperseded` | No upload is thrown away because another one started. | The first of two invoices is missing. | Holds |
| `ListedFilesAreStored` | A file that never reached storage is never listed. | Reviewers open an invoice with no file. | Holds |

## Covered code

All paths are under `apps/dashboard/`.

- `src/components/manage-events/wizard/useInvoiceUpload.ts`: all of it
- `src/components/manage-events/wizard/invoiceUploadState.ts`: `invoiceUploadReducer`, `isInvoiceUploadBusy`, `invoiceFromUpload`
- `src/components/manage-events/wizard/FundingSection.tsx`: `onInvoiceFiles`, `onFinished`, `addInvoiceManual`, `removeInvoice`
- `src/components/manage-events/wizard/LogisticsSection.tsx`: `onRoomFiles`, `removeRoomBookingFile`
- `src/components/manage-events/modals/EventRequestWizardModal.tsx`: `onUploadRoomBooking`, `updateFormData`, `handleSubmit`, `resetState`

Sync commit: `3d971db6c1887c86a2795c87e09959870b965a9b`. The model was last confirmed against the code at this commit. From the repo root, list what changed since:

```bash
git log --oneline 3d971db6..HEAD -- \
  apps/dashboard/src/components/manage-events/wizard/useInvoiceUpload.ts \
  apps/dashboard/src/components/manage-events/wizard/invoiceUploadState.ts \
  apps/dashboard/src/components/manage-events/wizard/FundingSection.tsx \
  apps/dashboard/src/components/manage-events/wizard/LogisticsSection.tsx \
  apps/dashboard/src/components/manage-events/modals/EventRequestWizardModal.tsx
```

Your change touches the verified code when it edits one of these functions, moves one of them, or adds another writer of the same state.

## Run the check

```bash
node tools/tla-check/check.mjs .cursor/skills/verify-request-attachments
```

It takes about 27 seconds. It needs Java 11 or later and `pnpm install`. The first run downloads TLC 1.7.4 and checks its sha256.

- Exit 0: every result matches `checks.json`. The holding properties hold, each known finding still breaks, and each broken variant breaks its property.
- Exit 1: a result differs. Lines marked `FAIL` and failed tests say which.
- Exit 2: the check did not run. The message says what is missing.

Read every result with the pstack `/statechart` skill. Give it `RequestAttachments.tla`, `chart.cfg`, which draws one invoice upload, and `chart-view.mjs`, which holds the labels.

## Tell a bug from a modelling error

**A test under "takes the model's steps" fails.** The code no longer does what the model says. The test name says which upload step changed, and for which kind of file. If you did not mean to change that behavior, it is a bug in your change. If you did, update the model.

**A property breaks that used to hold.** The output lists the steps. Replay them in `real-code.test`, one call for each step. If every step happens, the code has a bug. Report it, and leave the property as it is. If a step cannot happen, the model is wrong. Fix that action.

**A known finding's test fails.** Either you fixed the finding or its steps changed. See the next section.

## Update the check after an intended change

1. Change the action in the model that names the changed function. One action is one click or one answer from the network. Keep it that way.
2. Change `real-code.test` so that it checks the new step on the real code.
3. Give each holding property a broken variant in `checks.json`. The check refuses to run without one.
4. When you fix a finding, set its repair constant to `TRUE` in every `.cfg` file. Here that is `WaitForUploads`, `AddToCurrentList`, `DropResultsOfOtherRequests`, `ShowEveryFailure`. Remove the finding from `findings`, and its constant from `repaired`. Add a broken variant that sets the constant to `FALSE`. Change its test to expect the right result.
5. Run the check again until it exits 0.
6. Move the sync commit only after you have read the covered code at the new commit and the model describes it.

If covered code landed without this check, use `/maintain-formal-verification-skill`.

## Known findings

### `SubmittedRequestHasEveryUpload`

1. An officer uploads an invoice in Funding and presses Next while it uploads.
2. They press Submit. `handleSubmit` sends the form without the invoice.
3. The upload finishes, and its file goes nowhere.

A room booking file does the same.

### `ListedItemsStay`

1. An officer has one invoice and uploads a second one.
2. They press Remove on the first invoice while the second one uploads. `removeInvoice` waits for the dialog.
3. The upload finishes and adds the second invoice.
4. The officer confirms. `removeInvoice` writes the list from before the dialog, so both invoices are gone.

Two invoices uploaded in two visits to Funding also lose one. The first callback keeps the list of its last render.

### `RemovedItemsStayRemoved`

1. An officer uploads a second room booking file.
2. They remove the first file while the second one uploads.
3. The upload finishes. `onUploadRoomBooking` adds to the list from when the upload started, so the first file is back.

An invoice does this when the officer leaves Funding and comes back during the upload.

### `FilesStayInTheirRequest`

1. An officer uploads an invoice for one request and closes the form.
2. They open another request.
3. The upload finishes. `onFinished` writes the first request's invoices into the open form, in place of its own.

A room booking file does the same.

### `FailedUploadIsShown`

1. An officer uploads a room booking file.
2. Storage answers with an error, or the connection drops.
3. `onUploadRoomBooking` skips the file. The form shows nothing.

An invoice that fails after the officer leaves Funding also shows nothing.

## Scope

**Bounds.** Two uploads, two requests, and one kind of file in each run. 37,955 states. One upload of several room booking files counts as one upload. A pass covers these bounds, not every size.

**Assumptions.**

- Every upload and scan gets an answer. The model shows a request that never answers as one that is still running.
- A scan that reads nothing still adds the invoice with its file. The test checks that.

**Left out.** File type and size checks, what the scan reads, line items, and edits to an invoice's fields.
