export const title = "A published event on Google Calendar";

const shown = (v) => v.google.private.event === "shown" || v.google.public.event === "shown";

export const state = (v) => {
  if (v.lastRun === "alreadyDeleted") return "Every sync fails from now on";
  const stranded = ["private", "public"].some(
    (calendar) =>
      v.google[calendar].event === "shown" &&
      v.event.event !== "live" &&
      !v.queue.some((row) => row.calendar === calendar),
  );
  if (stranded) return "Cancelled, but on the calendar for good";
  const event = v.event.event === "live" ? "Published" : "Cancelled";
  if (v.event.event === "hidden" && v.edits === 0) return "Not published yet";
  if (event === "Published") {
    return shown(v) ? "Published, on the calendar" : "Published, not on the calendar yet";
  }
  if (v.pc !== "idle" && v.snapshot.includes("event")) {
    return "Cancelled while a sync adds it";
  }
  return shown(v) ? "Cancelled, waiting to be removed" : "Cancelled, off the calendar";
};

const LABELS = {
  Publish: "you publish it",
  Unpublish: "you unpublish or delete it",
  DeleteEvent: "you unpublish or delete it",
  PutCopy: "the hourly sync adds it",
  ReadPublishedEvents: "the hourly sync reads the events",
  ReadInternalEvents: "the hourly sync reads the events",
  ReadDeletionQueue: "the sync reads the removal requests",
  ClearDeletionQueue: "the sync drops the removal request",
  GoogleOutage: "Google does not answer",
};
export const step = (action, from, to) => {
  if (action !== "DeleteCopy") return LABELS[action] ?? null;
  if (to.lastRun === "alreadyDeleted") return "the sync asks Google to remove a copy it already removed";
  return shown(to) || !shown(from)
    ? "the sync removes it from one calendar"
    : "the hourly sync removes it from both calendars";
};

export const group = (v) => (shown(v) ? "On the calendar" : "Off the calendar");
export const colors = { "On the calendar": "teal", "Off the calendar": "blue" };
