------------------------- MODULE GoogleCalendarSync -------------------------
(* runGoogleCalendarSync in apps/dashboard/convex/googleCalendar.ts, run     *)
(* against officers who publish, unpublish and delete events at any moment.  *)
(* One action is one Convex query, one Convex mutation or one Google request. *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  RequestEvents,      \* rows of the events table
  InternalEvents,     \* rows of the internalEvents table
  MaxEdits, MaxSyncs, MaxOutages,
  \* Fixes in the code today. FALSE undoes one.
  ReadQueueBeforeEvents, AcceptAlreadyDeleted, KeepGoingAfterFailure,
  \* Broken variants. FALSE is the code today.
  IgnoreProtectedIds, ClearFailedRemovals, HideFailedRemovals, SendInternalToPublic

VARIABLES
  event,      \* per event: "hidden", "live" or "deleted" in Convex
  queue,      \* googleCalendarDeletionQueue rows
  google,     \* per calendar and event: "none", "shown" or "removed"
  pc,         \* the next call the running sync makes, or "idle"
  snapshot,   \* events the sync read as live, which become protected IDs
  todo,       \* Google requests left in the current phase
  batch,      \* queue rows the sync read
  cleared,    \* what the last clearDeletionQueue dropped
  failed,     \* removals that failed in the last run, each with the reason
  gone,       \* events cancelled before the last run began, and not live since
  lastRun,    \* "none", "ok", "stopped" early, or "removalFailed"
  edits, syncs, outages

vars == <<event, queue, google, pc, snapshot, todo, batch, cleared, failed,
          gone, lastRun, edits, syncs, outages>>

Events == RequestEvents \cup InternalEvents
Calendars == {"private", "public"}
CalendarsOf(e) == IF e \in RequestEvents THEN Calendars ELSE {"private"}
Live(S) == {e \in S : event[e] = "live"}

Init ==
  /\ event = [e \in Events |-> "hidden"]
  /\ queue = {}
  /\ google = [c \in Calendars |-> [e \in Events |-> "none"]]
  /\ pc = "idle"
  /\ snapshot = {} /\ todo = {} /\ batch = {} /\ cleared = {}
  /\ failed = {} /\ gone = {}
  /\ lastRun = "none"
  /\ edits = 0 /\ syncs = 0 /\ outages = 0

-----------------------------------------------------------------------------
(* Officers. Each is one mutation in events.ts or internalEvents.ts.         *)

Edit == edits < MaxEdits /\ edits' = edits + 1
SyncUntouched == UNCHANGED <<google, pc, snapshot, todo, batch, cleared,
                             failed, lastRun, syncs, outages>>
QueueRemoval(e) ==
  queue' = queue \cup {[calendar |-> c, event |-> e, row |-> edits] : c \in CalendarsOf(e)}

\* events.updateStatus to completed, or internalEvents.create
Publish(e) ==
  /\ Edit /\ event[e] = "hidden"
  /\ event' = [event EXCEPT ![e] = "live"]
  /\ gone' = gone \ {e}
  /\ UNCHANGED queue /\ SyncUntouched

\* events.updateStatus or events.update taking a published event off the list
Unpublish(e) ==
  /\ Edit /\ e \in RequestEvents /\ event[e] = "live"
  /\ event' = [event EXCEPT ![e] = "hidden"]
  /\ UNCHANGED gone /\ QueueRemoval(e) /\ SyncUntouched

\* events.remove or internalEvents.remove
DeleteEvent(e) ==
  /\ Edit /\ event[e] = "live"
  /\ event' = [event EXCEPT ![e] = "deleted"]
  /\ UNCHANGED gone /\ QueueRemoval(e) /\ SyncUntouched

-----------------------------------------------------------------------------
(* The sync. crons.ts runs it hourly, one run at a time.                     *)

OfficersUntouched == UNCHANGED <<event, edits>>

FinishRun(result) == pc' = "idle" /\ todo' = {} /\ lastRun' = result

\* The first read of a run
BeginRun ==
  /\ pc = "idle" /\ syncs < MaxSyncs /\ syncs' = syncs + 1
  /\ gone' = {e \in Events : event[e] # "live"}
  /\ cleared' = {} /\ failed' = {}

\* selectGoogleCalendarDeletionsForSync
Protected(r) == r.event \in snapshot
EnterRemovals(rows) ==
  /\ todo' = {<<r.calendar, r.event>> : r \in {q \in rows : IgnoreProtectedIds \/ ~Protected(q)}}
  /\ pc' = IF todo' = {} THEN "clear" ELSE "delete"
AfterCopies ==
  IF ReadQueueBeforeEvents THEN EnterRemovals(batch) ELSE pc' = "readQueue" /\ todo' = {}

\* getPendingDeletionQueue
ReadDeletionQueue ==
  /\ batch' = queue
  /\ IF ReadQueueBeforeEvents
     THEN BeginRun /\ pc' = "readPublished" /\ UNCHANGED todo
     ELSE /\ pc = "readQueue" /\ EnterRemovals(queue)
          /\ UNCHANGED <<syncs, gone, cleared, failed>>
  /\ UNCHANGED <<queue, google, snapshot, lastRun, outages>> /\ OfficersUntouched

\* getPublishedEventsForSync
ReadPublishedEvents ==
  /\ IF ReadQueueBeforeEvents
     THEN pc = "readPublished" /\ UNCHANGED <<syncs, gone, batch, cleared, failed>>
     ELSE BeginRun /\ batch' = {}
  /\ snapshot' = Live(RequestEvents)
  /\ pc' = "readInternal"
  /\ UNCHANGED <<queue, google, todo, lastRun, outages>> /\ OfficersUntouched

\* getInternalEventsForSync
ReadInternalEvents ==
  /\ pc = "readInternal"
  /\ snapshot' = snapshot \cup Live(InternalEvents)
  /\ pc' = "putPrivate"
  /\ todo' = {<<"private", e>> : e \in snapshot'}
  /\ UNCHANGED <<queue, google, batch, cleared, failed, gone, lastRun, syncs, outages>>
  /\ OfficersUntouched

PublicSource == IF SendInternalToPublic THEN snapshot ELSE snapshot \cap RequestEvents

\* createOrUpdateGoogleEvent. It writes status confirmed, which revives a
\* removed copy.
PutCopy(c, e) ==
  /\ pc \in {"putPrivate", "putPublic"} /\ <<c, e>> \in todo
  /\ google' = [google EXCEPT ![c][e] = "shown"]
  /\ todo' = todo \ {<<c, e>>}
  /\ UNCHANGED <<queue, pc, snapshot, batch, cleared, failed, gone, lastRun, syncs, outages>>
  /\ OfficersUntouched

\* saveSyncState, after the last copy of a calendar
SaveSyncState ==
  /\ pc \in {"putPrivate", "putPublic"} /\ todo = {}
  /\ IF pc = "putPrivate"
     THEN pc' = "putPublic" /\ todo' = {<<"public", e>> : e \in PublicSource}
     ELSE AfterCopies
  /\ UNCHANGED <<queue, google, snapshot, batch, cleared, failed, gone, lastRun, syncs, outages>>
  /\ OfficersUntouched

\* processQueuedGoogleCalendarDeletions goes on with the next removal.
NextRemoval(c, e) ==
  /\ todo' = todo \ {<<c, e>>}
  /\ pc' = IF todo' = {} THEN "clear" ELSE pc
  /\ UNCHANGED lastRun
RemovalFailed(c, e, reason) ==
  /\ failed' = failed \cup {<<c, e, reason>>}
  /\ IF KeepGoingAfterFailure THEN NextRemoval(c, e) ELSE FinishRun("removalFailed")
RemovalIsNext(c, e) ==
  /\ pc = "delete" /\ <<c, e>> \in todo
  /\ c = "public" => \A t \in todo : t[1] = "public"

\* deleteGoogleEvent, private calendar first. Google answers 404 for a copy
\* it never had and 410 for one it already removed.
DeleteCopy(c, e) ==
  /\ RemovalIsNext(c, e)
  /\ IF google[c][e] = "removed" /\ ~AcceptAlreadyDeleted
     THEN RemovalFailed(c, e, "alreadyDeleted") /\ UNCHANGED google
     ELSE /\ google' = [google EXCEPT ![c][e] = IF @ = "shown" THEN "removed" ELSE @]
          /\ NextRemoval(c, e) /\ UNCHANGED failed
  /\ UNCHANGED <<queue, snapshot, batch, cleared, gone, syncs, outages>>
  /\ OfficersUntouched

\* A removal that still fails after fetchGoogleWithRetry gives up
GoogleRefusesRemoval(c, e) ==
  /\ RemovalIsNext(c, e) /\ outages < MaxOutages /\ outages' = outages + 1
  /\ RemovalFailed(c, e, "outage")
  /\ UNCHANGED <<queue, google, snapshot, batch, cleared, gone, syncs>> /\ OfficersUntouched

\* clearDeletionQueue, one mutation for every row the run is done with. The
\* run then throws when a removal failed.
ClearDeletionQueue ==
  /\ pc = "clear"
  /\ LET kept == {r \in batch : ~ClearFailedRemovals
                    /\ \E f \in failed : f[1] = r.calendar /\ f[2] = r.event} IN
       /\ queue' = queue \ (batch \ kept)
       /\ cleared' = batch \ kept
  /\ FinishRun(IF failed = {} \/ HideFailedRemovals THEN "ok" ELSE "removalFailed")
  /\ UNCHANGED <<google, snapshot, batch, failed, gone, syncs, outages>> /\ OfficersUntouched

\* Listing a calendar or writing a copy still fails after fetchGoogleWithRetry
\* gives up, so the run throws before its removals.
GoogleOutage ==
  /\ pc \in {"putPrivate", "putPublic"} /\ outages < MaxOutages
  /\ outages' = outages + 1
  /\ FinishRun("stopped")
  /\ UNCHANGED <<queue, google, snapshot, batch, cleared, failed, gone, syncs>>
  /\ OfficersUntouched

Rest == pc = "idle" /\ UNCHANGED vars

Next ==
  \/ \E e \in Events : Publish(e)
  \/ \E e \in Events : Unpublish(e)
  \/ \E e \in Events : DeleteEvent(e)
  \/ ReadDeletionQueue
  \/ ReadPublishedEvents
  \/ ReadInternalEvents
  \/ \E c \in Calendars, e \in Events : PutCopy(c, e)
  \/ SaveSyncState
  \/ \E c \in Calendars, e \in Events : DeleteCopy(c, e)
  \/ \E c \in Calendars, e \in Events : GoogleRefusesRemoval(c, e)
  \/ ClearDeletionQueue
  \/ GoogleOutage
  \/ Rest

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
\* A cancelled event still shown in Google always has a removal waiting.
CancelledEventHasRemovalQueued ==
  \A e \in Events : \A c \in CalendarsOf(e) :
    google[c][e] = "shown" /\ event[e] # "live"
      => \E r \in queue : r.calendar = c /\ r.event = e

\* An event cancelled before a run begins is off both calendars when that run
\* succeeds.
CancelledEventsLeaveWithNextSync ==
  pc = "idle" /\ lastRun = "ok"
    => \A e \in gone : \A c \in CalendarsOf(e) : google[c][e] # "shown"

\* A copy that Google already removed never counts as a failure.
AlreadyDeletedCopyNeverFailsSync == \A f \in failed : f[3] # "alreadyDeleted"

\* When a removal fails, the run still removes every other cancelled event.
FailedRemovalStopsNoOther ==
  pc = "idle" /\ lastRun = "removalFailed"
    => \A e \in gone : \A c \in CalendarsOf(e) :
         google[c][e] = "shown" => \E f \in failed : f[1] = c /\ f[2] = e

\* A run with a failed removal fails, so the failure shows in the logs.
FailedRemovalFailsTheRun == pc = "idle" /\ failed # {} => lastRun = "removalFailed"

\* After a successful run, every event it read that is still live is shown.
LiveEventsAreShownAfterSync ==
  pc = "idle" /\ lastRun = "ok"
    => \A e \in snapshot : event[e] = "live"
         => \A c \in CalendarsOf(e) : google[c][e] = "shown"

\* A removal leaves the queue only after Google removed the copy, unless the
\* run read the event as live.
RemovalWaitsForGoogle ==
  \A r \in cleared : Protected(r) \/ google[r.calendar][r.event] # "shown"

\* An internal event never reaches the public calendar.
InternalEventsStayPrivate ==
  \A e \in InternalEvents : google["public"][e] = "none"
=============================================================================
