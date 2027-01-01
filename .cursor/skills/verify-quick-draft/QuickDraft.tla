----------------------------- MODULE QuickDraft -----------------------------
(* Which Manage Events screen is open, and whether work typed into the quick  *)
(* draft form survives. transitionSurface in manageEventsSurface.ts picks the *)
(* screen. DraftEventModal owns the form. handleCreateDraft, handleUpdateDraft *)
(* and handleDelete in routes/_dashboard/manage-events.tsx make the requests. *)
(* One action is one click or one answer from Convex.                         *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  MaxForms,       \* draft forms opened in one visit to the page
  MaxDeletes,
  \* Repairs for the known findings. FALSE is the code today.
  KeepFormUntilSaved, CloseOwnFormOnly, CarryUnsavedEdits,
  \* Broken variants. FALSE is the code today.
  SkipDiscardPrompt, DismissWhateverIsOpen

VARIABLES
  surface,     \* ManageEventsSurface.kind, reduced to the screens that matter
  form,        \* number of the draft form opened last
  typed,       \* the open form holds work that is not saved
  sent,        \* the open form is waiting for its own save
  prompt,      \* the discard prompt is open
  saves,       \* draft saves in flight: the form and the surface kind it closes
  event,       \* the event open in the view screen
  deletes,     \* deletes in flight, by event
  lost,        \* how typed work was lost without the officer choosing to
  wronglyClosed, deleted

vars == <<surface, form, typed, sent, prompt, saves, event, deletes, lost,
          wronglyClosed, deleted>>

DraftForms == {"draftCreate", "draftEdit"}
Events == {"first event", "second event"}
Saves == [form : 1..MaxForms, closes : DraftForms]

Init ==
  /\ surface = "none" /\ form = 0
  /\ typed = FALSE /\ sent = FALSE /\ prompt = FALSE
  /\ saves = {} /\ event = "none" /\ deletes = {} /\ lost = {}
  /\ wronglyClosed = FALSE /\ deleted = {}

Viewing == UNCHANGED <<event, deletes, deleted, wronglyClosed>>
CloseForm == surface' = "none" /\ typed' = FALSE /\ sent' = FALSE /\ prompt' = FALSE

-----------------------------------------------------------------------------
(* The officer. A screen covers the page, so a new one opens from "none".     *)

\* newDraft from Quick Draft or a calendar date, or edit on a stored draft
OpenDraftForm(kind) ==
  /\ surface = "none" /\ form < MaxForms
  /\ surface' = kind /\ form' = form + 1
  /\ typed' = FALSE /\ sent' = FALSE
  /\ UNCHANGED <<prompt, saves, lost>> /\ Viewing

\* updateField
Type ==
  /\ surface \in DraftForms /\ ~prompt /\ ~typed /\ ~sent
  /\ typed' = TRUE
  /\ UNCHANGED <<surface, form, sent, prompt, saves, lost>> /\ Viewing

\* handleSubmit in DraftEventModal calls onSubmit and closes without waiting
SaveDraft ==
  /\ surface \in DraftForms /\ typed /\ ~prompt /\ ~sent
  /\ saves' = saves \cup {[form |-> form, closes |-> surface]}
  /\ IF KeepFormUntilSaved
     THEN sent' = TRUE /\ UNCHANGED <<surface, typed, prompt>>
     ELSE CloseForm
  /\ UNCHANGED <<form, lost>> /\ Viewing

\* handleClose asks when the form is dirty
Cancel ==
  /\ surface \in DraftForms /\ ~prompt /\ ~sent
  /\ IF typed /\ ~SkipDiscardPrompt
     THEN prompt' = TRUE /\ UNCHANGED <<surface, typed, sent, lost>>
     ELSE CloseForm /\ lost' = IF typed THEN lost \cup {"cancel"} ELSE lost
  /\ UNCHANGED <<form, saves>> /\ Viewing

KeepEditing ==
  /\ prompt /\ prompt' = FALSE
  /\ UNCHANGED <<surface, form, typed, sent, saves, lost>> /\ Viewing

DiscardChanges ==
  /\ prompt /\ CloseForm
  /\ UNCHANGED <<form, saves, lost>> /\ Viewing

\* Convert to Event Request hands the form to the request wizard, which takes
\* the data as its clean starting point
Convert ==
  /\ surface \in DraftForms /\ ~prompt /\ ~sent
  /\ surface' = "wizard"
  /\ UNCHANGED <<form, typed, sent, prompt, saves, lost>> /\ Viewing

\* Cancel in the wizard with nothing changed since Convert. Changes made in the
\* wizard are in verify-request-wizard.
CancelWizard ==
  /\ surface = "wizard" /\ ~prompt
  /\ IF typed /\ CarryUnsavedEdits
     THEN prompt' = TRUE /\ UNCHANGED <<surface, typed, sent, lost>>
     ELSE CloseForm /\ lost' = IF typed THEN lost \cup {"convert"} ELSE lost
  /\ UNCHANGED <<form, saves>> /\ Viewing

SubmitWizard ==
  /\ surface = "wizard" /\ ~prompt /\ CloseForm
  /\ UNCHANGED <<form, saves, lost>> /\ Viewing

ViewEvent(e) ==
  /\ surface = "none" /\ e \notin deleted
  /\ surface' = "view" /\ event' = e
  /\ UNCHANGED <<form, typed, sent, prompt, saves, lost, deletes, deleted, wronglyClosed>>

CloseView ==
  /\ surface = "view" /\ surface' = "none" /\ event' = "none"
  /\ UNCHANGED <<form, typed, sent, prompt, saves, lost, deletes, deleted, wronglyClosed>>

\* handleDelete, after Delete Event is confirmed
DeleteEvent ==
  /\ surface = "view" /\ event \notin deletes
  /\ Cardinality(deletes \cup deleted) < MaxDeletes
  /\ deletes' = deletes \cup {event}
  /\ UNCHANGED <<surface, form, typed, sent, prompt, saves, lost, event, deleted, wronglyClosed>>

-----------------------------------------------------------------------------
(* Answers from Convex.                                                       *)

\* handleCreateDraft and handleUpdateDraft dispatch close with their kind.
\* transitionSurface closes whichever form of that kind is open.
DraftSaved(s) ==
  /\ s \in saves /\ saves' = saves \ {s}
  /\ IF surface = s.closes /\ (CloseOwnFormOnly => s.form = form)
     THEN /\ CloseForm
          /\ lost' = IF typed /\ s.form # form THEN lost \cup {"another save"} ELSE lost
     ELSE UNCHANGED <<surface, typed, sent, prompt, lost>>
  /\ UNCHANGED form /\ Viewing

DraftSaveFails(s) ==
  /\ s \in saves /\ saves' = saves \ {s}
  /\ IF s.form = form /\ surface = s.closes /\ sent
     THEN sent' = FALSE /\ UNCHANGED lost
     ELSE lost' = lost \cup {"failed save"} /\ UNCHANGED sent
  /\ UNCHANGED <<surface, form, typed, prompt>> /\ Viewing

\* handleDelete dispatches eventDismissed with the event's ID
EventDeleted(e) ==
  /\ e \in deletes /\ deletes' = deletes \ {e} /\ deleted' = deleted \cup {e}
  /\ IF surface = "view" /\ (event = e \/ DismissWhateverIsOpen)
     THEN surface' = "none" /\ event' = "none" /\ wronglyClosed' = (wronglyClosed \/ event # e)
     ELSE UNCHANGED <<surface, event, wronglyClosed>>
  /\ UNCHANGED <<form, typed, sent, prompt, saves, lost>>

Rest == surface = "none" /\ UNCHANGED vars

Next ==
  \/ \E kind \in DraftForms : OpenDraftForm(kind)
  \/ Type \/ SaveDraft \/ Cancel \/ KeepEditing \/ DiscardChanges
  \/ Convert \/ CancelWizard \/ SubmitWizard
  \/ \E e \in Events : ViewEvent(e)
  \/ CloseView \/ DeleteEvent
  \/ \E s \in Saves : DraftSaved(s)
  \/ \E s \in Saves : DraftSaveFails(s)
  \/ \E e \in Events : EventDeleted(e)
  \/ Rest

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
\* When saving a draft fails, the officer still has what they typed.
FailedSaveKeepsTypedWork == "failed save" \notin lost

\* A save that finishes never closes a form that was opened after it.
LateSaveLeavesOtherFormsOpen == "another save" \notin lost

\* Edits carried into the request wizard are not dropped without asking.
ConvertedEditsAreNotDroppedSilently == "convert" \notin lost

\* Cancel asks before it drops typed work.
CancelAsksFirst == "cancel" \notin lost

\* A delete that finishes closes only the event it deleted.
DeleteClosesOnlyItsEvent == ~wronglyClosed

\* chart.cfg stops a run at its first bug, which keeps the chart readable.
StopAtFirstBug == lost = {}
=============================================================================
