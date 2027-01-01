------------------------- MODULE RequestAttachments -------------------------
(* Files an officer attaches to the event request that is open in the wizard. *)
(* EventRequestWizardModal owns both uploads for as long as the form is open.  *)
(* Invoices go through useInvoiceUpload and FundingSection. Room booking      *)
(* files go through useRoomBookingUpload and LogisticsSection. One action is  *)
(* one click or one answer from the network, which React applies in one       *)
(* render.                                                                    *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  Kinds,          \* which attachment the run is about
  MaxUploads, MaxRequests,
  \* TRUE is the code today. A broken variant sets one of these to FALSE.
  WaitForUploads, AddToCurrentList, DropResultsOfOtherRequests, ShowEveryFailure,
  \* FALSE is the code today. A broken variant sets one of these to TRUE.
  AllowSecondUpload, ListFailedUploads

VARIABLES
  kind,
  screen,      \* "section" shows the upload button, "elsewhere" another step
  request,     \* the request that is open, counted from 1
  list,        \* formData.invoices or formData.roomBookingFiles
  expected,    \* the same list if only the officer's actions counted
  uploads,     \* one record per upload, in the order they started
  removal,     \* the open Remove dialog: the item and the list it was opened on
  missing      \* uploads still running when their request was submitted

vars == <<kind, screen, request, list, expected, uploads, removal, missing>>

Ids == 1..MaxUploads
Typed(r) == [request |-> r, id |-> 0]           \* an invoice typed by hand
File(r, u) == [request |-> r, id |-> u]
NoUpload == [phase |-> "none", request |-> 0, base |-> {}]
NoRemoval == [open |-> FALSE, item |-> Typed(0), base |-> {}]
Items == [request : 1..MaxRequests, id : 0..MaxUploads]
Busy(u) == uploads[u].phase \in {"uploading", "scanning"}
Mine(u) == uploads[u].request = request

Init ==
  /\ kind \in Kinds
  /\ screen = "elsewhere" /\ request = 1
  /\ list = {} /\ expected = {}
  /\ uploads = [u \in Ids |-> NoUpload]
  /\ removal = NoRemoval
  /\ missing = {}

-----------------------------------------------------------------------------
(* The officer. An open Remove dialog covers the rest of the wizard.          *)

Free == ~removal.open

OpenSection ==
  /\ Free /\ screen = "elsewhere" /\ screen' = "section"
  /\ UNCHANGED <<kind, request, list, expected, uploads, removal, missing>>

LeaveSection ==
  /\ Free /\ screen = "section" /\ screen' = "elsewhere"
  /\ UNCHANGED <<kind, request, list, expected, uploads, removal, missing>>

\* onInvoiceFiles and onRoomFiles. Neither takes a file while an upload of its
\* kind runs for this request, whatever step the officer visited meanwhile.
StartUpload(u) ==
  /\ Free /\ screen = "section"
  /\ uploads[u].phase = "none" /\ \A v \in Ids : v < u => uploads[v].phase # "none"
  /\ AllowSecondUpload \/ \A v \in Ids : ~(Busy(v) /\ Mine(v))
  /\ uploads' = [v \in Ids |->
       IF v = u THEN [phase |-> "uploading", request |-> request, base |-> list]
       ELSE IF Busy(v) /\ Mine(v) /\ kind = "invoice"
       THEN [uploads[v] EXCEPT !.phase = "superseded"]
       ELSE uploads[v]]
  /\ UNCHANGED <<kind, screen, request, list, expected, removal, missing>>

\* addInvoiceManual
TypeInvoice ==
  /\ Free /\ screen = "section" /\ kind = "invoice" /\ Typed(request) \notin expected
  /\ list' = list \cup {Typed(request)}
  /\ expected' = expected \cup {Typed(request)}
  /\ UNCHANGED <<kind, screen, request, uploads, removal, missing>>

\* removeInvoice and removeRoomBookingFile wait for the dialog, then take the
\* item out of the list as it is by then.
ClickRemove(item) ==
  /\ Free /\ screen = "section" /\ item \in list
  /\ removal' = [open |-> TRUE, item |-> item, base |-> list]
  /\ UNCHANGED <<kind, screen, request, list, expected, uploads, missing>>

ConfirmRemove ==
  /\ removal.open
  /\ list' = (IF AddToCurrentList THEN list ELSE removal.base) \ {removal.item}
  /\ expected' = expected \ {removal.item}
  /\ removal' = NoRemoval
  /\ UNCHANGED <<kind, screen, request, uploads, missing>>

KeepItem ==
  /\ removal.open /\ removal' = NoRemoval
  /\ UNCHANGED <<kind, screen, request, list, expected, uploads, missing>>

StillRunning == {u \in Ids : Busy(u) /\ Mine(u)}

\* handleSubmit. Submit sits on the Review step and is off while an upload runs.
Submit ==
  /\ Free /\ screen = "elsewhere"
  /\ WaitForUploads => StillRunning = {}
  /\ screen' = "closed"
  /\ missing' = missing \cup StillRunning
  /\ UNCHANGED <<kind, request, list, expected, uploads, removal>>

\* Cancel, with Discard Changes when the form asks. It asks while an upload runs.
\* resetState then resets both uploads, so their results are dropped.
Discard ==
  /\ Free /\ screen \in {"section", "elsewhere"}
  /\ screen' = "closed"
  /\ UNCHANGED <<kind, request, list, expected, uploads, removal, missing>>

\* resetState when the wizard opens again. The wizard never unmounts.
OpenNextRequest ==
  /\ screen = "closed" /\ request < MaxRequests
  /\ screen' = "elsewhere" /\ request' = request + 1
  /\ list' = {} /\ expected' = {}
  /\ UNCHANGED <<kind, uploads, removal, missing>>

-----------------------------------------------------------------------------
(* Answers from storage and from the invoice scan.                            *)

\* The storage upload of an invoice worked, so the scan starts
InvoiceStored(u) ==
  /\ kind = "invoice" /\ uploads[u].phase = "uploading"
  /\ uploads' = [uploads EXCEPT ![u].phase = "scanning"]
  /\ UNCHANGED <<kind, screen, request, list, expected, removal, missing>>

\* updateInvoices and updateRoomBookingFiles in the modal. A scan that reads
\* nothing still adds the invoice with its file.
AddsTo(u, item) ==
  LET base == IF AddToCurrentList THEN list ELSE uploads[u].base
  IN IF screen = "closed" \/ (DropResultsOfOtherRequests /\ ~Mine(u))
     THEN UNCHANGED <<list, expected>>
     ELSE /\ list' = base \cup {item}
          /\ expected' = IF Mine(u) THEN expected \cup {item} ELSE expected

FinishUpload(u) ==
  /\ uploads[u].phase = IF kind = "invoice" THEN "scanning" ELSE "uploading"
  /\ uploads' = [uploads EXCEPT ![u].phase = "done"]
  /\ AddsTo(u, File(uploads[u].request, u))
  /\ UNCHANGED <<kind, screen, request, removal, missing>>

UploadFails(u) ==
  /\ uploads[u].phase = "uploading"
  /\ uploads' = [uploads EXCEPT ![u].phase = "failed"]
  /\ IF ListFailedUploads THEN AddsTo(u, File(uploads[u].request, u))
     ELSE UNCHANGED <<list, expected>>
  /\ UNCHANGED <<kind, screen, request, removal, missing>>

Rest == screen = "closed" /\ UNCHANGED vars

Next ==
  \/ OpenSection \/ LeaveSection \/ TypeInvoice
  \/ \E u \in Ids : StartUpload(u)
  \/ \E item \in Items : ClickRemove(item)
  \/ ConfirmRemove \/ KeepItem \/ Submit \/ Discard \/ OpenNextRequest
  \/ \E u \in Ids : InvoiceStored(u)
  \/ \E u \in Ids : FinishUpload(u)
  \/ \E u \in Ids : UploadFails(u)
  \/ Rest

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
Open == screen # "closed"

\* A submitted request carries every file whose upload was started for it.
SubmittedRequestHasEveryUpload == missing = {}

\* Nothing leaves the list unless the officer removes it.
ListedItemsStay == Open => expected \subseteq list

\* An item the officer removed does not come back.
RemovedItemsStayRemoved ==
  Open => {item \in list : item.request = request} \subseteq expected

\* A file uploaded for one request never lands in another.
FilesStayInTheirRequest == Open => \A item \in list : item.request = request

\* While its request is open, a failed upload shows a message on every step,
\* until the officer starts the next upload of that kind.
MessageOnScreen == screen = "section" \/ ShowEveryFailure
FailedUploadIsShown ==
  Open => \A u \in Ids :
    (uploads[u].phase = "failed" /\ Mine(u) /\ \A v \in Ids : v > u => uploads[v].phase = "none")
      => MessageOnScreen

\* No upload is thrown away because another one started.
NoUploadIsSuperseded == \A u \in Ids : uploads[u].phase # "superseded"

\* A file that never reached storage is never listed.
ListedFilesAreStored ==
  \A item \in list : item.id # 0 => uploads[item.id].phase # "failed"
=============================================================================
