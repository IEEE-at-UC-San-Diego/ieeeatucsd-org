import { describe, expect, it, vi } from "vitest";
import { getExecutiveAnalytics } from "./users";

vi.mock("./_generated/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./_generated/server")>()),
  query: (definition: unknown) => definition,
}));

vi.mock("./permissions", () => ({ requireAdminAccess: vi.fn() }));

function analytics(
  tables: Record<string, unknown[]>,
  fiscalYearStart?: number,
) {
  const query = getExecutiveAnalytics as unknown as {
    handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown>;
  };
  const db = {
    query: (table: string) => ({ collect: async () => tables[table] }),
  };
  return query.handler(
    { db },
    { logtoId: "admin", authToken: "token", fiscalYearStart },
  );
}

describe("getExecutiveAnalytics", () => {
  it("counts check-ins by published event and distinct users by fiscal month and year", async () => {
    const july = Date.UTC(2025, 6, 1);
    const nextJuly = Date.UTC(2026, 6, 1);
    const events = [
      { _id: "previous", startDate: july - 1, published: true },
      { _id: "a", startDate: july, published: true },
      { _id: "b", startDate: july + 1, published: true },
      { _id: "empty", startDate: july + 2, published: true },
      { _id: "draft", startDate: july, published: false },
      { _id: "june", startDate: nextJuly - 1, published: true },
    ];
    const attendees = [
      { eventId: "previous", userId: "u1", timeCheckedIn: july },
      { eventId: "a", userId: "u1", timeCheckedIn: july },
      { eventId: "b", userId: "u1", timeCheckedIn: july + 1 },
      { eventId: "b", userId: "u2", timeCheckedIn: july + 1 },
      { eventId: "draft", userId: "u3", timeCheckedIn: july },
      { eventId: "june", userId: "u2", timeCheckedIn: nextJuly },
    ];

    expect(
      await analytics({ events, attendees, users: [] }, 2025),
    ).toMatchObject({
      fiscalYearOptions: [
        { startYear: 2026 },
        { startYear: 2025 },
        { startYear: 2024 },
      ],
      overview: { eventsHosted: 4, totalAttendees: 4, uniqueAttendees: 2 },
      comparisons: { totalAttendees: 300 },
      monthlyTrend: expect.arrayContaining([
        { month: "Jul", eventsHosted: 3, attendees: 3, uniqueAttendees: 2 },
        { month: "Jun", eventsHosted: 1, attendees: 1, uniqueAttendees: 1 },
        { month: "Jan", eventsHosted: 0, attendees: 0, uniqueAttendees: 0 },
      ]),
      topEvents: [
        { eventId: "b", attendees: 2 },
        { eventId: "a", attendees: 1 },
        { eventId: "june", attendees: 1 },
        { eventId: "empty", attendees: 0 },
      ],
    });
  });

  it("uses finite join dates for fiscal years even when no events were published", async () => {
    const tables = {
      events: [{ published: false, startDate: Number.NaN }],
      attendees: [{ timeCheckedIn: Infinity }],
      users: [
        { joinDate: Date.UTC(2025, 5, 30) },
        { joinDate: Date.UTC(2025, 6, 1), signedUp: true, status: "active" },
      ],
    };
    expect(await analytics(tables, 2030)).toMatchObject({
      fiscalYearOptions: [{ startYear: 2025 }, { startYear: 2024 }],
      selectedFiscalYear: 2025,
      overview: { eventsHosted: 0, newUsers: 1 },
    });
  });

  it("falls back to the current fiscal year when there are no records", async ({
    onTestFinished,
  }) => {
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 0, 1));
    onTestFinished(() => now.mockRestore());
    expect(
      await analytics({ events: [], attendees: [], users: [] }),
    ).toMatchObject({
      selectedFiscalYear: 2025,
      overview: { totalAttendees: 0, uniqueAttendees: 0 },
      comparisons: { totalAttendees: null },
      topEvents: [],
    });
  });
});
