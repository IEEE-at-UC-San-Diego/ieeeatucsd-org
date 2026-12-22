import { afterEach, describe, expect, it, vi } from "vitest";
import { listForOfficerCalendar } from "./events";
import {
  buildGoogleCalendarEventUrl,
  buildGoogleCalendarIcsUrl,
  buildGoogleCalendarSubscribeUrl,
  generateGoogleCalendarEventId,
} from "./googleCalendarIds";

vi.mock("./_generated/server", () => ({
  query: (definition: unknown) => definition,
  mutation: (definition: unknown) => definition,
}));

const args = { logtoId: "officer", authToken: "" };
const calendar = listForOfficerCalendar as unknown as {
  handler: (ctx: unknown, input: typeof args) => Promise<unknown>;
};

const fields = {
  _id: "event1",
  _creationTime: 100,
  eventName: "Workshop",
  eventDescription: "Learn to solder",
  eventType: "technical",
  department: "events",
  location: "Lab",
  startDate: 200,
  endDate: 300,
  status: "approved",
};

function context(role: string, published = true) {
  const rows = [
    {
      ...fields,
      published,
      eventCode: "SECRET",
      requestedUser: "organizer",
      attendees: ["legacy"],
    },
    { ...fields, _id: "draft", published: false },
    { ...fields, _id: "unlisted", published: undefined },
  ];
  const query = vi.fn((table: string) => ({
    withIndex(
      index: string,
      filter: (q: { eq: (field: string, value: unknown) => void }) => void,
    ) {
      const eq = vi.fn();
      filter({ eq });
      if (table === "users") {
        expect(index).toBe("by_logtoId");
        expect(eq.mock.calls).toEqual([["logtoId", args.logtoId]]);
        return { first: async () => ({ role, status: "active" }) };
      }
      expect(table).toBe("events");
      expect(index).toBe("by_published");
      expect(eq.mock.calls).toEqual([["published", true]]);
      return { collect: async () => rows.filter((row) => row.published) };
    },
  }));
  return {
    auth: { getUserIdentity: async () => ({ subject: args.logtoId }) },
    db: { query },
  };
}

describe("events.listForOfficerCalendar", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("rejects an unauthenticated request before any reads", async () => {
    const ctx = {
      ...context("General Officer"),
      auth: { getUserIdentity: async () => null },
    };
    await expect(calendar.handler(ctx, args)).rejects.toThrow(
      "Missing auth token",
    );
    expect(ctx.db.query).not.toHaveBeenCalled();
  });

  it("requires officer access before reading events", async () => {
    const ctx = context("Member");
    await expect(calendar.handler(ctx, args)).rejects.toThrow(
      "officer access required",
    );
    expect(ctx.db.query.mock.calls).toEqual([["users"]]);
  });

  it("returns only calendar fields and links with no reads beyond auth and published events", async () => {
    const publicId = "events@example.org";
    const privateId = "officers@example.org";
    vi.stubEnv("PUBLIC_GOOGLE_CALENDAR_ID", publicId);
    vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", privateId);
    const ctx = context("General Officer");
    const eventId = generateGoogleCalendarEventId("published", fields._id);

    await expect(calendar.handler(ctx, args)).resolves.toStrictEqual({
      privateGoogleCalendarId: privateId,
      events: [
        {
          ...fields,
          publicGoogleEventId: eventId,
          publicGoogleEventUrl: buildGoogleCalendarEventUrl(eventId, publicId),
          publicGoogleCalendarId: publicId,
          publicGoogleCalendarSubscribeUrl:
            buildGoogleCalendarSubscribeUrl(publicId),
          publicGoogleCalendarIcsUrl: buildGoogleCalendarIcsUrl(publicId),
          privateGoogleEventId: eventId,
          privateGoogleEventUrl: buildGoogleCalendarEventUrl(
            eventId,
            privateId,
          ),
          privateGoogleCalendarId: privateId,
          privateGoogleCalendarSubscribeUrl:
            buildGoogleCalendarSubscribeUrl(privateId),
          privateGoogleCalendarIcsUrl: buildGoogleCalendarIcsUrl(privateId),
        },
      ],
    });
    expect(ctx.db.query.mock.calls).toEqual([["users"], ["events"]]);
  });

  it("keeps the officer subscription available without published events", async () => {
    vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", "officers@example.org");
    await expect(
      calendar.handler(context("Administrator", false), args),
    ).resolves.toEqual({
      privateGoogleCalendarId: "officers@example.org",
      events: [],
    });
  });

  it("returns null links when calendars are not configured", async () => {
    vi.stubEnv("PUBLIC_GOOGLE_CALENDAR_ID", undefined);
    vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", undefined);
    await expect(
      calendar.handler(context("Executive Officer"), args),
    ).resolves.toMatchObject({
      privateGoogleCalendarId: null,
      events: [
        {
          publicGoogleEventId: null,
          publicGoogleEventUrl: null,
          privateGoogleEventId: null,
          privateGoogleEventUrl: null,
        },
      ],
    });
  });
});
