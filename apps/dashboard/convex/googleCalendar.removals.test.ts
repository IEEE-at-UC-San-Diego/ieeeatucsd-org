import { generateKeyPairSync } from "node:crypto";
import { type FunctionReference, getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scheduledSync } from "./googleCalendar";
import { generateGoogleCalendarEventId } from "./googleCalendarIds";

vi.mock("./_generated/server", () => ({
  action: (definition: unknown) => definition,
  internalAction: (definition: unknown) => definition,
}));

const CALENDARS = ["private", "public"] as const;
type Calendar = (typeof CALENDARS)[number];
type QueueRow = { _id: string; calendar: Calendar; googleEventId: string };

const googleId = (event: string) => generateGoogleCalendarEventId("published", event);

/** One deployment and its Google calendars. Google answers a second delete with 410. */
class Deployment {
  published = new Set<string>();
  queue: QueueRow[] = [];
  google: Record<Calendar, Map<string, "shown" | "deleted">> = {
    private: new Map(),
    public: new Map(),
  };
  refusedDeletes = new Set<string>();
  beforeCall: (index: number) => void = () => {};
  private calls = 0;
  private rows = 0;

  publish(event: string) {
    this.published.add(event);
  }

  cancel(event: string) {
    this.published.delete(event);
    for (const calendar of CALENDARS) {
      this.queue.push({ _id: `row:${++this.rows}`, calendar, googleEventId: googleId(event) });
    }
  }

  async sync() {
    this.calls = 0;
    const call = this.convex;
    const { handler } = scheduledSync as unknown as { handler: (ctx: unknown) => Promise<void> };
    await handler({ runQuery: call, runMutation: call });
  }

  shown(event: string) {
    return CALENDARS.filter((calendar) => this.google[calendar].get(googleId(event)) === "shown");
  }

  queued(event: string) {
    return this.queue
      .filter((row) => row.googleEventId === googleId(event))
      .map((row) => row.calendar);
  }

  private convex = async (
    reference: FunctionReference<"query" | "mutation", "internal">,
    args: { ids?: string[] },
  ) => {
    this.beforeCall(this.calls++);
    switch (getFunctionName(reference)) {
      case "googleCalendarQueries:getPublishedEventsForSync":
        return [...this.published].map((event) => ({
          _id: event,
          eventName: event,
          startDate: Date.parse("2027-02-01T18:00:00Z"),
          endDate: Date.parse("2027-02-01T20:00:00Z"),
        }));
      case "googleCalendarQueries:getInternalEventsForSync":
        return [];
      case "googleCalendarQueries:getPendingDeletionQueue":
        return [...this.queue];
      case "googleCalendarQueries:clearDeletionQueue":
        this.queue = this.queue.filter((row) => !args.ids?.includes(row._id));
        return null;
      default:
        return null;
    }
  };

  fetch = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "oauth2.googleapis.com") {
      return Response.json({ access_token: "token" });
    }
    this.beforeCall(this.calls++);
    const [, calendar, id] = url.pathname.match(
      /calendars\/(private|public)\/events\/?(.*)$/,
    ) as [string, Calendar, string];
    const copies = this.google[calendar];
    if (!id) return Response.json({ items: [] });
    if (init?.method !== "DELETE") {
      copies.set(id, "shown");
      return Response.json({});
    }
    if (this.refusedDeletes.has(`${calendar} ${id}`)) {
      return Response.json({ error: { message: "Refused" } }, { status: 400 });
    }
    const copy = copies.get(id);
    if (copy !== "shown") return new Response("{}", { status: copy ? 410 : 404 });
    copies.set(id, "deleted");
    return new Response(null, { status: 204 });
  };
}

const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .privateKey.export({ type: "pkcs8", format: "pem" })
  .toString();

function deploy() {
  const deployment = new Deployment();
  vi.stubGlobal("fetch", deployment.fetch);
  return deployment;
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("GOOGLE_CLIENT_EMAIL", "sync@example.com");
  vi.stubEnv("GOOGLE_PRIVATE_KEY", privateKey);
  vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", "private");
  vi.stubEnv("PUBLIC_GOOGLE_CALENDAR_ID", "public");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("scheduledSync removals", () => {
  it("removes an event cancelled at any point during a sync by the end of the next one", async () => {
    const leftBehind: number[] = [];
    for (let moment = 0; ; moment += 1) {
      const deployment = deploy();
      deployment.publish("event");
      let cancelled = false;
      deployment.beforeCall = (index) => {
        if (index !== moment || cancelled) return;
        cancelled = true;
        deployment.cancel("event");
      };
      await deployment.sync();
      if (!cancelled) {
        expect(moment).toBeGreaterThan(5);
        break;
      }
      await deployment.sync();
      if (deployment.shown("event").length > 0) leftBehind.push(moment);
      expect(deployment.queue).toEqual([]);
    }
    expect(leftBehind).toEqual([]);
  });

  it("drops the removal of an event that was published again before the sync", async () => {
    const deployment = deploy();
    deployment.publish("event");
    await deployment.sync();
    deployment.cancel("event");
    deployment.publish("event");
    await deployment.sync();
    expect(deployment.shown("event")).toEqual(["private", "public"]);
    expect(deployment.queue).toEqual([]);
  });

  it("counts a copy that Google already deleted, or never had, as removed", async () => {
    const deployment = deploy();
    deployment.publish("event");
    await deployment.sync();
    deployment.cancel("event");
    await deployment.sync();
    deployment.publish("event");
    deployment.cancel("event");
    deployment.cancel("never synced");
    await deployment.sync();
    expect(deployment.queue).toEqual([]);
  });

  it("keeps a refused removal queued and logged, and still does the others", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const deployment = deploy();
    for (const event of ["refused", "other"]) deployment.publish(event);
    await deployment.sync();
    for (const event of ["refused", "other"]) deployment.cancel(event);
    deployment.refusedDeletes.add(`private ${googleId("refused")}`);

    await expect(deployment.sync()).rejects.toThrow("removals failed and stay queued: 1");
    expect(deployment.shown("refused")).toEqual(["private"]);
    expect(deployment.shown("other")).toEqual([]);
    expect(deployment.queued("refused")).toEqual(["private"]);
    expect(deployment.queued("other")).toEqual([]);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0].join(" ")).toContain(googleId("refused"));
    expect(logged.mock.calls[0].join(" ")).toContain("Refused");

    deployment.refusedDeletes.clear();
    await deployment.sync();
    expect(deployment.shown("refused")).toEqual([]);
    expect(deployment.queue).toEqual([]);
  });
});
