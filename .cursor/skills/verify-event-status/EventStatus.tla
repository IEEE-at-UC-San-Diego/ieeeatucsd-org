---------------------------- MODULE EventStatus ----------------------------
(* The status and public listing of one row of the events table.             *)
(* transitionEventRequest in apps/dashboard/convex/eventRequestTransition.ts *)
(* decides the move. create, update, updateStatus and remove in events.ts    *)
(* check the caller and write it. Each is one Convex mutation, one action.   *)
EXTENDS TLC

CONSTANTS
  StoredBefore104,      \* TRUE starts from rows the code before #104 could store
  \* Repair for the known finding. FALSE is the code today.
  RelistOnSameStatus,
  \* Broken variants. FALSE is the code today.
  ListingWrittenSeparately, SkipReviewerCheck, PublishFromAnyStatus,
  SkipOwnerCheck, ForgetCalendarOnUpdate

VARIABLES
  row,     \* status, published and isDraft, or status "none" / "deleted"
  old,     \* the row was stored before #104
  last     \* the last accepted call, with the row it started from

vars == <<row, old, last>>

Statuses == {"draft", "submitted", "pending", "needs_review", "approved",
             "completed", "declined"}
Open == {"draft", "submitted", "pending", "needs_review"}
Callers == [role : {"Member", "General Officer", "Administrator"}, owner : BOOLEAN]
Officer(c) == c.role # "Member"
Admin(c) == c.role = "Administrator"

Listing(s) == [status |-> s, published |-> s = "completed", isDraft |-> s = "draft"]
Gone(s) == [status |-> s, published |-> FALSE, isDraft |-> FALSE]
OldRow(s) == [status |-> s, published |-> TRUE, isDraft |-> FALSE]

NoCall == [role |-> "none", owner |-> FALSE, call |-> "none", arg |-> "none",
           from |-> Gone("none"), queued |-> FALSE]

Init ==
  /\ \/ row = Gone("none") /\ old = FALSE
     \/ StoredBefore104 /\ old = TRUE /\ row \in {OldRow("approved"), OldRow("declined")}
  /\ last = NoCall

Accept(c, call, arg, next, queued) ==
  /\ row' = next
  /\ last' = [role |-> c.role, owner |-> c.owner, call |-> call, arg |-> arg,
              from |-> row, queued |-> queued]
  /\ UNCHANGED old
Exists == row.status \in Statuses

-----------------------------------------------------------------------------
Create(c, arg) ==
  /\ row.status = "none" /\ c.owner
  /\ arg = "published" => Officer(c)
  /\ Accept(c, "create", arg,
       Listing(CASE arg = "draft" -> "draft"
                 [] arg = "published" -> "completed"
                 [] arg = "request" -> "submitted"), FALSE)

CanEdit(c) == SkipOwnerCheck \/ Officer(c) \/ (c.owner /\ row.status \in Open)

\* events.update without a published argument
EditDetails(c) ==
  /\ Exists /\ CanEdit(c)
  /\ Accept(c, "update", "details", row, FALSE)

\* events.update with published: true
UpdatePublished(c) ==
  /\ Exists /\ CanEdit(c) /\ Officer(c)
  /\ PublishFromAnyStatus \/ row.status \in {"approved", "completed"}
  /\ Accept(c, "update", "published", Listing("completed"), FALSE)

\* events.update with published: false
UpdateUnpublished(c) ==
  /\ Exists /\ CanEdit(c)
  /\ Accept(c, "update", "unpublished",
       CASE row.status = "completed" -> Listing("approved")
         [] row.status = "draft" -> Listing("draft")
         [] OTHER -> [row EXCEPT !.published = FALSE, !.isDraft = FALSE],
       row.published /\ ~ForgetCalendarOnUpdate)

ReviewEdges ==
  (Open \X {"submitted", "pending", "needs_review", "approved", "declined", "draft"})
  \cup ({"approved"} \X {"needs_review", "declined", "draft", "completed"})
  \cup ({"completed"} \X {"approved", "declined", "draft"})
  \cup ({"declined"} \X {"draft", "submitted"})

\* events.updateStatus
SetStatus(c, s) ==
  /\ Exists
  /\ \/ (Admin(c) \/ SkipReviewerCheck) /\ (s = row.status \/ <<row.status, s>> \in ReviewEdges)
     \/ row.status = "draft" /\ s = "submitted" /\ (c.owner \/ c.role = "General Officer")
  /\ LET next == IF s = row.status /\ ~RelistOnSameStatus THEN row
                 ELSE IF ListingWrittenSeparately THEN [row EXCEPT !.status = s]
                 ELSE Listing(s)
     IN Accept(c, "updateStatus", s, next, row.published /\ ~next.published)

\* events.remove
Remove(c) ==
  /\ Exists /\ CanEdit(c)
  /\ Accept(c, "remove", "none", Gone("deleted"), row.published)

Rest == row.status = "deleted" /\ UNCHANGED vars

Next ==
  \/ \E c \in Callers, arg \in {"draft", "request", "published"} : Create(c, arg)
  \/ \E c \in Callers : EditDetails(c)
  \/ \E c \in Callers : UpdatePublished(c)
  \/ \E c \in Callers : UpdateUnpublished(c)
  \/ \E c \in Callers, s \in Statuses : SetStatus(c, s)
  \/ \E c \in Callers : Remove(c)
  \/ Rest

Spec == Init /\ [][Next]_vars

\* Printed for real-code.test.ts, which compares every step with the code.
PrintStep ==
  \/ last'.call = "none"
  \/ row.status = "deleted"
  \/ PrintT(<<"step", last'.role, last'.owner, last'.call, last'.arg,
              row.status, row.published, row.isDraft,
              row'.status, row'.published, row'.isDraft, last'.queued>>)

-----------------------------------------------------------------------------
\* The public list shows an event exactly when its status is published.
ListingMatchesStatus ==
  ~old /\ Exists => row = Listing(row.status)

\* An accepted status change leaves the public list matching the new status.
StatusChangeSetsListing ==
  last.call = "updateStatus" => row.published = (last.arg = "completed")

\* Only an Administrator or Executive Officer approves or declines a request.
OnlyAdminsDecide ==
  /\ last.from.status \notin {"none", "completed", row.status}
  /\ row.status \in {"approved", "declined"}
  => last.role = "Administrator"

\* A request reaches the public list only from approved, and never by a member.
PublicOnlyAfterApproval ==
  row.published /\ ~last.from.published /\ last.call # "none"
    => /\ last.from.status \in {"none", "approved"}
       /\ last.role # "Member"

\* A member changes only their own request, and only until it is decided.
MembersTouchOnlyTheirOpenRequests ==
  last.role = "Member" /\ last.from.status # "none"
    => last.owner /\ last.from.status \in Open

\* Every call that takes an event off the public list queues its removal from
\* Google Calendar.
LeavingTheListQueuesRemoval ==
  last.from.published /\ ~row.published => last.queued
=============================================================================
