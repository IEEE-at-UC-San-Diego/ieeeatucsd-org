------------------------- MODULE GoogleCalendarSync -------------------------
(* runGoogleCalendarSync in apps/dashboard/convex/googleCalendar.ts, run     *)
(* against officers who publish, unpublish and delete events at any moment.  *)
(* One action is one Convex query, one Convex mutation or one Google request. *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  RequestEvents,      \* rows of the events table
  InternalEvents,     \* rows of the internalEvents table
  MaxEdits, MaxSyncs, MaxOutages,
  \* Repairs for the known findings. FALSE is the code today.
  KeepRemovedWhileClearing, AcceptAlreadyDeleted,
  \* Broken variants. FALSE is the code today.
  IgnoreProtectedIds, ClearBeforeDelete, SendInternalToPublic

VARIABLES
  event,      \* per event: "hidden", "live" or "deleted" in Convex
  queue,      \* googleCalendarDeletionQueue rows
  google,     \* per calendar and event: "none", "shown" or "removed"
  pc,         \* the next call the running sync makes, or "idle"
  snapshot,   \* events the sync read as live, which become protected IDs
  todo,       \* Google requests left in the current phase
  batch,      \* queue rows the sync read
  cleared,    \* what the last clearDeletionQueue dropped
  lastRun,    \* "none", "ok", "outage" or "alreadyDeleted"
  edits, syncs, outages

vars == <<event, queue, google, pc, snapshot, todo, batch, cleared, lastRun,
          edits, syncs, outages>>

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
  /\ lastRun = "none"
  /\ edits = 0 /\ syncs = 0 /\ outages = 0

-----------------------------------------------------------------------------
(* Officers. Each is one mutation in events.ts or internalEvents.ts.         *)

Edit == edits < MaxEdits /\ edits' = edits + 1
SyncUntouched == UNCHANGED <<google, pc, snapshot, todo, batch, cleared,
                             lastRun, syncs, outages>>
QueueRemoval(e) ==
  queue' = queue \cup {[calendar |-> c, event |-> e, row |-> edits] : c \in CalendarsOf(e)}

\* events.updateStatus to completed, or internalEvents.create
Publish(e) ==
  /\ Edit /\ event[e] = "hidden"
  /\ event' = [event EXCEPT ![e] = "live"]
  /\ UNCHANGED queue /\ SyncUntouched

\* events.updateStatus or events.update taking a published event off the list
Unpublish(e) ==
  /\ Edit /\ e \in RequestEvents /\ event[e] = "live"
  /\ event' = [event EXCEPT ![e] = "hidden"]
  /\ QueueRemoval(e) /\ SyncUntouched

\* events.remove or internalEvents.remove
DeleteEvent(e) ==
  /\ Edit /\ event[e] = "live"
  /\ event' = [event EXCEPT ![e] = "deleted"]
  /\ QueueRemoval(e) /\ SyncUntouched

-----------------------------------------------------------------------------
(* The sync. crons.ts runs it hourly, one run at a time.                     *)

OfficersUntouched == UNCHANGED <<event, edits>>

PublicSource(S) == IF SendInternalToPublic THEN S ELSE S \cap RequestEvents
EnterPublic(S) ==
  IF PublicSource(S) = {} THEN pc' = "readQueue" /\ todo' = {}
  ELSE pc' = "putPublic" /\ todo' = {<<"public", e>> : e \in PublicSource(S)}

\* getPublishedEventsForSync, the first read of a run
ReadPublishedEvents ==
  /\ pc = "idle" /\ syncs < MaxSyncs
  /\ syncs' = syncs + 1
  /\ snapshot' = Live(RequestEvents)
  /\ pc' = "readInternal"
  /\ todo' = {} /\ batch' = {} /\ cleared' = {}
  /\ UNCHANGED <<queue, google, lastRun, outages>> /\ OfficersUntouched

\* getInternalEventsForSync
ReadInternalEvents ==
  /\ pc = "readInternal"
  /\ LET read == snapshot \cup Live(InternalEvents) IN
       /\ snapshot' = read
       /\ IF read = {} THEN pc' = "readQueue" /\ todo' = {}
          ELSE pc' = "putPrivate" /\ todo' = {<<"private", e>> : e \in read}
  /\ UNCHANGED <<queue, google, batch, cleared, lastRun, syncs, outages>>
  /\ OfficersUntouched

\* createOrUpdateGoogleEvent. It writes status confirmed, which revives a
\* removed copy.
PutCopy(c, e) ==
  /\ pc \in {"putPrivate", "putPublic"} /\ <<c, e>> \in todo
  /\ google' = [google EXCEPT ![c][e] = "shown"]
  /\ IF todo # {<<c, e>>} THEN todo' = todo \ {<<c, e>>} /\ UNCHANGED pc
     ELSE IF pc = "putPrivate" THEN EnterPublic(snapshot)
     ELSE pc' = "readQueue" /\ todo' = {}
  /\ UNCHANGED <<queue, snapshot, batch, cleared, lastRun, syncs, outages>>
  /\ OfficersUntouched

\* getPendingDeletionQueue, then selectGoogleCalendarDeletionsForSync
Protected(r) == r.event \in snapshot
ReadDeletionQueue ==
  /\ pc = "readQueue"
  /\ batch' = queue
  /\ todo' = {<<r.calendar, r.event>> : r \in {q \in queue : IgnoreProtectedIds \/ ~Protected(q)}}
  /\ pc' = IF ClearBeforeDelete \/ todo' = {} THEN "clear" ELSE "delete"
  /\ UNCHANGED <<queue, google, snapshot, cleared, lastRun, syncs, outages>>
  /\ OfficersUntouched

FinishRun(result) == pc' = "idle" /\ todo' = {} /\ lastRun' = result

\* deleteGoogleEvent, private calendar first. Google answers 404 for a copy
\* it never had and 410 for one it already removed.
DeleteCopy(c, e) ==
  /\ pc = "delete" /\ <<c, e>> \in todo
  /\ c = "public" => \A t \in todo : t[1] = "public"
  /\ IF google[c][e] = "removed" /\ ~AcceptAlreadyDeleted
     THEN FinishRun("alreadyDeleted") /\ UNCHANGED google
     ELSE /\ google' = [google EXCEPT ![c][e] = IF @ = "shown" THEN "removed" ELSE @]
          /\ IF todo # {<<c, e>>}
             THEN todo' = todo \ {<<c, e>>} /\ UNCHANGED <<pc, lastRun>>
             ELSE IF ClearBeforeDelete THEN FinishRun("ok")
             ELSE pc' = "clear" /\ todo' = {} /\ UNCHANGED lastRun
  /\ UNCHANGED <<queue, snapshot, batch, cleared, syncs, outages>>
  /\ OfficersUntouched

\* clearDeletionQueue, one mutation for every row the run read
ClearDeletionQueue ==
  /\ pc = "clear"
  /\ LET keep == {r \in batch : KeepRemovedWhileClearing /\ Protected(r) /\ event[r.event] # "live"} IN
       /\ queue' = queue \ (batch \ keep)
       /\ cleared' = batch \ keep
  /\ IF ClearBeforeDelete /\ todo # {} THEN pc' = "delete" /\ UNCHANGED <<todo, lastRun>>
     ELSE FinishRun("ok")
  /\ UNCHANGED <<google, snapshot, batch, syncs, outages>> /\ OfficersUntouched

\* A Google request still fails after fetchGoogleWithRetry gives up, so the
\* run throws.
GoogleOutage ==
  /\ pc \in {"putPrivate", "putPublic", "delete"} /\ outages < MaxOutages
  /\ outages' = outages + 1
  /\ FinishRun("outage")
  /\ UNCHANGED <<queue, google, snapshot, batch, cleared, syncs>> /\ OfficersUntouched

Rest == pc = "idle" /\ UNCHANGED vars

Next ==
  \/ \E e \in Events : Publish(e)
  \/ \E e \in Events : Unpublish(e)
  \/ \E e \in Events : DeleteEvent(e)
  \/ ReadPublishedEvents
  \/ ReadInternalEvents
  \/ \E c \in Calendars, e \in Events : PutCopy(c, e)
  \/ ReadDeletionQueue
  \/ \E c \in Calendars, e \in Events : DeleteCopy(c, e)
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

\* A copy that Google already removed never fails a run.
AlreadyDeletedCopyNeverFailsSync == lastRun # "alreadyDeleted"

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
