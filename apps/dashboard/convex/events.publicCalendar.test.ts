import { afterEach, describe, expect, it, vi } from "vitest";
import { listPublicCalendar } from "./events";
import { buildGoogleCalendarEventUrl, generateGoogleCalendarEventId } from "./googleCalendarIds";

vi.mock("./_generated/server", () => ({
  query: (definition: unknown) => definition,
  mutation: (definition: unknown) => definition,
}));

const event = {
  _id: "events:workshop",
  eventName: "Workshop",
  eventDescription: "Soldering",
  location: "Jacobs Hall",
  startDate: 1_762_000_000_000,
  endDate: 1_762_003_600_000,
};

async function readCalendar() {
  const rows = [
    {
      ...event,
      published: true,
      eventCode: "CHECKIN",
      requestedUser: "officer",
      attendees: ["member"],
      invoices: [{ total: 100 }],
      files: ["flyer"],
      privateGoogleEventUrl: "private",
    },
    { ...event, _id: "events:draft", published: false },
  ];
  const eq = vi.fn((field: "published", value: boolean) =>
    rows.filter((row) => row[field] === value),
  );
  const query = vi.fn(() => ({
    withIndex(index: string, range: (q: { eq: typeof eq }) => typeof rows) {
      expect(index).toBe("by_published");
      const matches = range({ eq });
      return { collect: async () => matches };
    },
  }));

  const { handler } = listPublicCalendar as unknown as {
    handler: (ctx: unknown) => Promise<unknown>;
  };
  const result = await handler({ db: { query } });
  expect(query.mock.calls).toEqual([["events"]]);
  expect(eq.mock.calls).toEqual([["published", true]]);
  return result;
}

describe("events.listPublicCalendar", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads only published events and returns exactly the website fields", async () => {
    vi.stubEnv("PUBLIC_GOOGLE_CALENDAR_ID", "public@example.org");
    vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", "private@example.org");
    const id = generateGoogleCalendarEventId("published", event._id);
    expect(await readCalendar()).toStrictEqual([
      {
        ...event,
        publicGoogleEventId: id,
        publicGoogleEventUrl: buildGoogleCalendarEventUrl(id, "public@example.org"),
      },
    ]);
  });

  it("leaves links null when only the private calendar is configured", async () => {
    vi.stubEnv("PUBLIC_GOOGLE_CALENDAR_ID", undefined);
    vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", "private@example.org");
    expect(await readCalendar()).toStrictEqual([
      { ...event, publicGoogleEventId: null, publicGoogleEventUrl: null },
    ]);
  });
});
