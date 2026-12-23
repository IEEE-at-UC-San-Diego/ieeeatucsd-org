import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPublishedEventsFromConvex } from "../convexEvents";

const event = {
  _id: "events:workshop",
  eventName: "Workshop",
  eventDescription: "Soldering",
  location: "Jacobs Hall",
  startDate: 1_762_000_000_000,
  endDate: 1_762_003_600_000,
  publicGoogleEventId: "ieeepublishedworkshop",
  publicGoogleEventUrl: "https://calendar.google.com/event",
};

describe("fetchPublishedEventsFromConvex", () => {
  const request = vi.fn<typeof fetch>();
  const paths = () =>
    request.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).path);

  beforeEach(() => {
    vi.stubEnv("CONVEX_SELF_HOSTED_URL", "http://127.0.0.1:3210");
    vi.stubGlobal("fetch", request);
  });

  afterEach(() => {
    request.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("requests the calendar once and preserves the public event links", async () => {
    request.mockResolvedValueOnce(
      Response.json({ status: "success", value: [event] }),
    );
    expect(await fetchPublishedEventsFromConvex()).toStrictEqual([event]);
    expect(paths()).toEqual(["events:listPublicCalendar"]);
  });

  it("projects legacy rows when the website rolls out first", async () => {
    request
      .mockResolvedValueOnce(
        Response.json({
          status: "error",
          errorMessage:
            "Could not find public function for 'events:listPublicCalendar'. Did you forget to run `npx convex deploy`?",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          status: "success",
          value: [{ ...event, attendeeCount: 23, eventCode: "CHECKIN" }],
        }),
      );
    expect(await fetchPublishedEventsFromConvex()).toStrictEqual([event]);
    expect(paths()).toEqual([
      "events:listPublicCalendar",
      "events:listPublished",
    ]);
  });

  it("does not retry an unrelated failure with the expensive query", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    request.mockRejectedValueOnce(new Error("Network unavailable"));
    expect(await fetchPublishedEventsFromConvex()).toEqual([]);
    expect(paths()).toEqual(["events:listPublicCalendar"]);
  });
});
