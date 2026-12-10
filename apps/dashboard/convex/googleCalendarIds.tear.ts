import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import { generateGoogleCalendarEventId } from "./googleCalendarIds";

const EVENT_IDS = ["9", "w", "0", "x", "1", "y", "2", "z", "a", "b"] as const;

type Act = { eventId: (typeof EVENT_IDS)[number] };

type Binding = { eventId: string; googleId: string };

type Snap = { bindings: Binding[] };

type App = { bindings: Binding[] };

const calendar = host<App, Act, null, Snap>({
  open: () => ({ bindings: [] }),
  act: (app, action) => {
    const googleId = generateGoogleCalendarEventId("published", action.eventId);
    if (!app.bindings.some((binding) => binding.eventId === action.eventId)) {
      app.bindings.push({ eventId: action.eventId, googleId });
    }
    return null;
  },
  observe: (app) => ({ bindings: app.bindings }),
});

export default test<Act, undefined, { calendar: typeof calendar }>({
  id: "google-event-ids",
  maxSteps: 8,
  hosts: { calendar },
  choices(): Choice<Act>[] {
    return EVENT_IDS.map((eventId) =>
      choice({ eventId }, eventId === "9" || eventId === "w" ? 3 : 1),
    );
  },
  act(w, action) {
    w.hosts.calendar.send(action);
  },
  check(w) {
    const seen = new Map<string, string>();
    for (const binding of w.snapshots.calendar.bindings) {
      const prior = seen.get(binding.googleId);
      assert(
        prior === undefined || prior === binding.eventId,
        "unique-google-id",
        `${prior} and ${binding.eventId} both map to ${binding.googleId}`,
      );
      seen.set(binding.googleId, binding.eventId);
    }
  },
});
