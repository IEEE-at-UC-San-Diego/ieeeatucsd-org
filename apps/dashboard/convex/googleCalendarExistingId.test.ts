import { generateKeyPairSync } from "node:crypto";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scheduledSync } from "./googleCalendar";
import { generateGoogleCalendarEventId } from "./googleCalendarIds";

const convexEventId = "1g1gm48r3wk2td1v894n0ntycnp89z0";
const oldGoogleEventId = "ieeepublished1g1gm48r39k2td1v894n0nt1cnp8920";

type CalendarName = "private" | "public";

type QueuedDeletion = {
  _id: string;
  calendar: CalendarName;
  googleEventId: string;
  reason: "event_unpublished";
  createdAt: number;
};

type SyncCtx = {
  runQuery: (reference: never) => Promise<unknown>;
  runMutation: (reference: never, args: { ids?: string[] }) => Promise<null>;
};

const publishedEvent = {
  _id: convexEventId,
  eventName: "Already synced",
  eventDescription: "On the calendar",
  location: "Room 1",
  startDate: Date.now() + 86_400_000,
  endDate: Date.now() + 90_000_000,
  published: true,
};

function calendarEvent(id: string) {
  return {
    id,
    summary: publishedEvent.eventName,
    start: {
      dateTime: new Date(publishedEvent.startDate).toISOString(),
      timeZone: "America/Los_Angeles",
    },
    end: {
      dateTime: new Date(publishedEvent.endDate).toISOString(),
      timeZone: "America/Los_Angeles",
    },
  };
}

describe("an event already on the calendar", () => {
  const calendars: Record<CalendarName, Map<string, ReturnType<typeof calendarEvent>>> = {
    private: new Map(),
    public: new Map(),
  };
  let published = true;
  let queue: QueuedDeletion[] = [];

  beforeEach(() => {
    published = true;
    queue = [];
    calendars.private = new Map([[oldGoogleEventId, calendarEvent(oldGoogleEventId)]]);
    calendars.public = new Map([[oldGoogleEventId, calendarEvent(oldGoogleEventId)]]);

    const { privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
    vi.stubEnv("GOOGLE_CLIENT_EMAIL", "calendar@example.com");
    vi.stubEnv("GOOGLE_PRIVATE_KEY", privateKey);
    vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", "private");
    vi.stubEnv("PUBLIC_GOOGLE_CALENDAR_ID", "public");

    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.hostname === "oauth2.googleapis.com") {
        return Response.json({ access_token: "token", expires_in: 3600 });
      }

      const match = url.pathname.match(/\/calendars\/(private|public)\/events\/?(.*)$/);
      if (!match) throw new Error(`Unexpected Google URL ${url.pathname}`);
      const calendar = calendars[match[1] as CalendarName];
      const eventId = decodeURIComponent(match[2] ?? "");
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : {};

      if (method === "GET") {
        return Response.json({ items: [...calendar.values()] });
      }
      if (method === "PUT") {
        if (!calendar.has(eventId)) return new Response("{}", { status: 404 });
        calendar.set(eventId, body);
        return Response.json(body);
      }
      if (method === "POST") {
        calendar.set(body.id, body);
        return Response.json(body);
      }
      if (method === "DELETE") {
        if (!calendar.has(eventId)) return new Response("{}", { status: 404 });
        calendar.delete(eventId);
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected ${method}`);
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps one copy through the next sync and removes it when cancelled", async () => {
    const ctx: SyncCtx = {
      runQuery: async (reference: never) => {
        const name = getFunctionName(reference).split(":")[1];
        if (name === "getPublishedEventsForSync") return published ? [publishedEvent] : [];
        if (name === "getInternalEventsForSync") return [];
        if (name === "getSyncState") return null;
        if (name === "getPendingDeletionQueue") return queue;
        throw new Error(`Unexpected query ${name}`);
      },
      runMutation: async (reference: never, args: { ids?: string[] }) => {
        const name = getFunctionName(reference).split(":")[1];
        if (name === "saveSyncState") return null;
        if (name === "clearDeletionQueue") {
          const cleared = new Set(args.ids ?? []);
          queue = queue.filter((item) => !cleared.has(item._id));
          return null;
        }
        throw new Error(`Unexpected mutation ${name}`);
      },
    };

    const sync = scheduledSync as unknown as {
      _handler: (ctx: SyncCtx, args: Record<string, never>) => Promise<void>;
    };

    await sync._handler(ctx, {});

    expect([...calendars.private.keys()]).toEqual([oldGoogleEventId]);
    expect([...calendars.public.keys()]).toEqual([oldGoogleEventId]);

    published = false;
    const queuedGoogleEventId = generateGoogleCalendarEventId("published", convexEventId);
    queue = [
      {
        _id: "queue-private",
        calendar: "private",
        googleEventId: queuedGoogleEventId,
        reason: "event_unpublished",
        createdAt: Date.now(),
      },
      {
        _id: "queue-public",
        calendar: "public",
        googleEventId: queuedGoogleEventId,
        reason: "event_unpublished",
        createdAt: Date.now(),
      },
    ];

    await sync._handler(ctx, {});

    expect([...calendars.private.keys()]).toEqual([]);
    expect([...calendars.public.keys()]).toEqual([]);
    expect(queue).toEqual([]);
  });
});
