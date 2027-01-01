--------------------------- MODULE RequestWizard ---------------------------
(* The event request wizard, from opening it to the stored request.           *)
(* wizardReducer in src/hooks/wizardState.ts owns the step and the phase.     *)
(* EventRequestWizardModal owns the form and the discard prompt.              *)
(* handleCreateRequest, handleSaveRequest and handleUpdateRequest in          *)
(* routes/_dashboard/manage-events.tsx make the Convex calls. One action is   *)
(* one click or one answer from Convex.                                       *)
EXTENDS Naturals

CONSTANTS
  Openings,       \* how the run may open the wizard
  \* Repair for the known finding. FALSE is the code today.
  SubmitInOneCall,
  \* Broken variants. FALSE is the code today.
  SkipStepChecks, SubmitWhilePending, MarkLaterEditsSaved

VARIABLES
  opened,      \* "new request", "new from draft form", "stored draft" or "stored request"
  open, step, phase,
  requirements, basics, logistics,   \* what each step's check looks at
  unsaved,     \* edits since the form was opened or last saved
  late,        \* edits made while a save is in flight
  prompt,      \* Discard This Event Request?
  call,        \* the Convex call in flight: "none", "save", "create", "details" or "status"
  sent,        \* submits sent and not answered
  created,     \* requests this wizard created
  stored,      \* status of the stored row, or "none"
  changed,     \* this submit already wrote the stored row
  lost, unchecked

vars == <<opened, open, step, phase, requirements, basics, logistics, unsaved,
          late, prompt, call, sent, created, stored, changed, lost, unchecked>>

Steps == 1..6
Review == 6
Editable == open /\ ~prompt /\ phase \in {"editing", "failed"}
Pending == phase \in {"saving", "submitting"}
Stored == opened \in {"stored draft", "stored request"}

Init ==
  /\ opened \in Openings
  /\ open = TRUE
  /\ step = IF opened = "new request" THEN 1 ELSE 2
  /\ phase = "editing"
  /\ requirements = (opened # "new request")
  /\ basics \in BOOLEAN /\ logistics \in BOOLEAN
  /\ opened = "new request" => ~basics /\ ~logistics
  /\ unsaved = FALSE /\ late = FALSE /\ prompt = FALSE
  /\ call = "none" /\ sent = 0 /\ created = 0
  /\ stored = CASE opened = "stored draft" -> "draft"
                [] opened = "stored request" -> "submitted"
                [] OTHER -> "none"
  /\ changed = FALSE /\ lost = FALSE /\ unchecked = FALSE

-----------------------------------------------------------------------------
(* The officer.                                                               *)

Form == <<requirements, basics, logistics, unsaved, late>>
Server == <<call, sent, created, stored, changed>>

StepReady ==
  CASE step = 1 -> requirements
    [] step = 2 -> basics
    [] step = 3 -> logistics
    [] OTHER -> TRUE

\* The fields stay enabled while a save is in flight
Edit(r, b, l) ==
  /\ open /\ ~prompt /\ phase \in {"editing", "failed", "saving"}
  /\ requirements' = r /\ basics' = b /\ logistics' = l
  /\ unsaved' = TRUE /\ late' = (late \/ phase = "saving")
  /\ UNCHANGED <<opened, open, step, phase, prompt, lost, unchecked>> /\ UNCHANGED Server

TickRequirements == step = 1 /\ ~requirements /\ Edit(TRUE, basics, logistics)
UntickRequirements == step = 1 /\ requirements /\ Edit(FALSE, basics, logistics)
FillBasics == step = 2 /\ ~basics /\ Edit(requirements, TRUE, logistics)
ClearBasics == step = 2 /\ basics /\ Edit(requirements, FALSE, logistics)
FillLogistics == step = 3 /\ ~logistics /\ Edit(requirements, basics, TRUE)
ClearLogistics == step = 3 /\ logistics /\ Edit(requirements, basics, FALSE)
ChangeDetails == step \in 2..5 /\ (~unsaved \/ (phase = "saving" /\ ~late))
                 /\ Edit(requirements, basics, logistics)

NextStep ==
  /\ Editable /\ step < Review /\ (StepReady \/ SkipStepChecks)
  /\ step' = step + 1
  /\ UNCHANGED <<opened, open, phase, prompt, lost, unchecked>>
  /\ UNCHANGED Form /\ UNCHANGED Server

Back ==
  /\ Editable /\ step > 1 /\ step' = step - 1
  /\ UNCHANGED <<opened, open, phase, prompt, lost, unchecked>>
  /\ UNCHANGED Form /\ UNCHANGED Server

\* handleSave. Only a stored row has a Save button.
Save ==
  /\ Editable /\ Stored /\ step >= 2 /\ basics /\ logistics
  /\ phase' = "saving" /\ call' = "save" /\ late' = FALSE
  /\ UNCHANGED <<opened, open, step, requirements, basics, logistics, unsaved, prompt,
                 sent, created, stored, changed, lost, unchecked>>

\* handleSubmit, then handleCreateRequest or handleUpdateRequest
Submit ==
  /\ step = Review
  /\ Editable \/ (SubmitWhilePending /\ open /\ phase = "submitting" /\ sent < 2)
  /\ phase' = "submitting" /\ sent' = sent + 1
  /\ call' = IF Stored THEN "details" ELSE "create"
  /\ changed' = FALSE
  /\ unchecked' = (unchecked \/ ~(requirements /\ basics /\ logistics))
  /\ UNCHANGED <<opened, open, step, prompt, created, stored, lost>> /\ UNCHANGED Form

CloseWizard ==
  /\ open' = FALSE /\ prompt' = FALSE
  /\ UNCHANGED <<opened, step, phase, unchecked>> /\ UNCHANGED Form /\ UNCHANGED Server

\* requestClose
Cancel ==
  /\ open /\ ~prompt /\ ~Pending
  /\ IF unsaved /\ phase # "succeeded"
     THEN /\ prompt' = TRUE
          /\ UNCHANGED <<opened, open, step, phase, lost, unchecked>>
          /\ UNCHANGED Form /\ UNCHANGED Server
     ELSE CloseWizard /\ lost' = (lost \/ (late /\ phase # "succeeded"))

KeepEditing ==
  /\ prompt /\ prompt' = FALSE
  /\ UNCHANGED <<opened, open, step, phase, lost, unchecked>>
  /\ UNCHANGED Form /\ UNCHANGED Server

DiscardChanges == prompt /\ CloseWizard /\ UNCHANGED lost

-----------------------------------------------------------------------------
(* Convex.                                                                    *)

Answered == UNCHANGED <<opened, open, step, requirements, basics, logistics, prompt, lost, unchecked>>

SaveWorks ==
  /\ call = "save" /\ call' = "none" /\ phase' = "editing"
  /\ unsaved' = (late /\ ~MarkLaterEditsSaved)
  /\ UNCHANGED <<late, sent, created, stored, changed>> /\ Answered

SubmitWorks ==
  /\ phase' = "succeeded" /\ sent' = sent - 1
  /\ unsaved' = FALSE /\ late' = FALSE /\ Answered

CreateWorks ==
  /\ call = "create" /\ sent > 0
  /\ call' = IF sent = 1 THEN "none" ELSE "create"
  /\ created' = created + 1 /\ SubmitWorks /\ UNCHANGED <<stored, changed>>

\* updateEvent. For a stored draft, updateEventStatus is a second call.
DetailsWork ==
  /\ call = "details" /\ changed' = TRUE
  /\ IF opened = "stored draft" /\ ~SubmitInOneCall
     THEN call' = "status" /\ UNCHANGED <<phase, sent, unsaved, late>> /\ Answered
     ELSE call' = "none" /\ SubmitWorks
  /\ UNCHANGED created
  /\ stored' = IF opened = "stored draft" /\ SubmitInOneCall THEN "submitted" ELSE stored

\* updateEventStatus to submitted. transitionEventRequest takes a General
\* Officer's submit only from draft.
StatusWorks ==
  /\ call = "status" /\ stored = "draft"
  /\ call' = "none" /\ stored' = "submitted"
  /\ SubmitWorks /\ UNCHANGED <<created, changed>>

CallFails ==
  /\ call # "none" /\ call' = "none" /\ phase' = "failed"
  /\ sent' = 0
  /\ UNCHANGED <<unsaved, late, created, stored, changed>> /\ Answered

\* Another officer submits, approves and publishes the same draft
SomeoneElsePublishes ==
  /\ opened = "stored draft" /\ open /\ stored = "draft"
  /\ stored' = "published"
  /\ UNCHANGED <<opened, open, step, phase, prompt, lost, unchecked, call, sent, created, changed>>
  /\ UNCHANGED Form

Rest == ~open /\ UNCHANGED vars

Next ==
  \/ TickRequirements \/ UntickRequirements \/ FillBasics \/ ClearBasics \/ FillLogistics \/ ClearLogistics
  \/ ChangeDetails \/ NextStep \/ Back \/ Save \/ Submit
  \/ Cancel \/ KeepEditing \/ DiscardChanges
  \/ SaveWorks \/ CreateWorks \/ DetailsWork \/ StatusWorks \/ CallFails
  \/ SomeoneElsePublishes
  \/ Rest

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
\* A request is sent only after the requirements, basics and logistics checks.
SubmitPassesEveryCheck == ~unchecked

\* One Submit creates one request.
OneRequestPerWizard == created <= 1

\* The wizard never drops edits without asking.
EditsAreNotDroppedSilently == ~lost

\* When Submit reports a failure, the stored request is as it was before.
FailedSubmitChangesNothing == phase = "failed" => ~changed

\* chart-draft.cfg draws a complete draft that no one else touches, and stops a
\* run at its first bug.
CompleteUntouchedDraft ==
  basics /\ logistics /\ stored # "published" /\ FailedSubmitChangesNothing
=============================================================================
