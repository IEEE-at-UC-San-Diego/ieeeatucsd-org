import { generateKeyPairSync } from "node:crypto";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as events from "@convex/events";
import { scheduledSync } from "@convex/googleCalendar";
import { generateGoogleCalendarEventId } from "@convex/googleCalendarIds";
import * as queries from "@convex/googleCalendarQueries";
import * as internalEvents from "@convex/internalEvents";
import { ConvexTables, handlerOf } from "../../../tools/tla-check/convexTables";

vi.mock("@convex/_generated/server", () => {
  const same = (definition: unknown) => definition;
  return {
    query: same,
    mutation: same,
    action: same,
    internalQuery: same,
    internalMutation: same,
    internalAction: same,
  };
});

vi.mock("@convex/permissions", async (importOriginal) => {
  const admin = { role: "Administrator", logtoId: "admin" };
  return {
    ...(await importOriginal<object>()),
    requireCurrentUser: async () => admin,
    requireOfficerAccess: async () => admin,
  };
});

type Calendar = "private" | "public";

const auth = { logtoId: "admin", authToken: "token" };
const calendars: Calendar[] = ["private", "public"];

/** Real Convex handlers over in-memory tables, and a Google that answers like the API. */
class World {
  tables = new ConvexTables();
  google: Record<Calendar, Map<string, "shown" | "removed">> = {
    private: new Map(),
    public: new Map(),
  };
  steps: string[] = [];
  before: (step: string, index: number) => Promise<void> | void = () => {};
  failOn: ((step: string) => boolean) | undefined;
  private calls = 0;

  private async step(name: string) {
    await this.before(name, this.calls++);
    this.steps.push(name);
  }

  private convexCall = async (reference: never, args: Record<string, unknown>) => {
    const name = getFunctionName(reference).split(":")[1] as keyof typeof queries;
    await this.step(name);
    return handlerOf(queries[name])(this.tables, args);
  };

  private fetch = async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === "oauth2.googleapis.com") {
      return Response.json({ access_token: "token", expires_in: 3600 });
    }
    const [, calendar, id] = url.pathname.match(/calendars\/(private|public)\/events\/?(.*)$/) as [
      string,
      Calendar,
      string,
    ];
    const copies = this.google[calendar];
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const step = `${method} ${calendar} ${this.label(id || body.id)}`.trim();
    await this.step(step);
    if (this.failOn?.(step)) return new Response("{}", { status: 400 });
    switch (method) {
      case "GET":
        return Response.json({ items: [] });
      case "PUT":
        if (!copies.has(id)) return new Response("{}", { status: 404 });
        copies.set(id, "shown");
        return Response.json({});
      case "POST":
        copies.set(body.id, "shown");
        return Response.json({});
      case "DELETE": {
        const copy = copies.get(id);
        if (!copy) return new Response("{}", { status: 404 });
        if (copy === "removed") return new Response("{}", { status: 410 });
        copies.set(id, "removed");
        return new Response(null, { status: 204 });
      }
      default:
        throw new Error(`Unexpected ${method}`);
    }
  };

  names = new Map<string, string>();
  private label(googleId: string | undefined) {
    return googleId ? (this.names.get(googleId) ?? googleId) : "";
  }

  install() {
    vi.stubGlobal("fetch", this.fetch);
  }

  async addRequest(name: string) {
    const _id = `events:${name}`;
    this.names.set(generateGoogleCalendarEventId("published", _id), name);
    this.tables.table("events").push({
      _id,
      eventName: name,
      status: "approved",
      published: false,
      isDraft: false,
      startDate: 1_900_000_000_000,
      endDate: 1_900_000_600_000,
    });
  }

  async addInternal(name: string) {
    const _id = (await handlerOf(internalEvents.create)(this.tables, {
      ...auth,
      name,
      location: "EBU1",
      startDate: 1_900_000_000_000,
      endDate: 1_900_000_600_000,
      eventType: "meeting",
    })) as string;
    this.names.set(generateGoogleCalendarEventId("internal", _id), name);
    return _id;
  }

  setStatus(name: string, status: "approved" | "completed") {
    return handlerOf(events.updateStatus)(this.tables, { ...auth, id: `events:${name}`, status });
  }
  publish = (name: string) => this.setStatus(name, "completed");
  unpublish = (name: string) => this.setStatus(name, "approved");
  remove = (name: string) => handlerOf(events.remove)(this.tables, { ...auth, id: `events:${name}` });
  removeInternal = (id: string) => handlerOf(internalEvents.remove)(this.tables, { ...auth, id });

  sync = async () => {
    this.steps = [];
    this.calls = 0;
    await handlerOf(scheduledSync)(
      { runQuery: this.convexCall, runMutation: this.convexCall },
      {},
    );
  };

  shown(calendar: Calendar) {
    return [...this.google[calendar]]
      .filter(([, copy]) => copy === "shown")
      .map(([id]) => this.label(id));
  }
  isLive(name: string) {
    return Boolean(this.tables.find(`events:${name}`)?.published);
  }
  queued(calendar: Calendar, name: string) {
    return this.tables.table("googleCalendarDeletionQueue").some(
      (row) => row.calendar === calendar && this.label(String(row.googleEventId)) === name,
    );
  }

  cancelledWithoutRemoval(name: string) {
    return calendars.filter(
      (calendar) =>
        this.shown(calendar).includes(name) && !this.isLive(name) && !this.queued(calendar, name),
    );
  }
}

const key = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({
  type: "pkcs8",
  format: "pem",
});

let world: World;
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("GOOGLE_CLIENT_EMAIL", "sync@example.com");
  vi.stubEnv("GOOGLE_PRIVATE_KEY", String(key));
  vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", "private");
  vi.stubEnv("PUBLIC_GOOGLE_CALENDAR_ID", "public");
  world = new World();
  world.install();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the real sync takes the model's steps", () => {
  it("calls Convex and Google in the model's order", async () => {
    await world.addRequest("kept");
    await world.addRequest("cancelled");
    await world.addInternal("internal");
    await world.publish("kept");
    await world.publish("cancelled");
    await world.sync();
    await world.unpublish("cancelled");
    await world.sync();

    expect(world.steps).toEqual([
      "getPendingDeletionQueue",
      "getPublishedEventsForSync",
      "getInternalEventsForSync",
      "getSyncState",
      "getSyncState",
      "GET private",
      "PUT private kept",
      "PUT private internal",
      "saveSyncState",
      "GET public",
      "PUT public kept",
      "saveSyncState",
      "DELETE private cancelled",
      "DELETE public cancelled",
      "clearDeletionQueue",
    ]);
    expect(world.shown("private")).toEqual(["kept", "internal"]);
    expect(world.shown("public")).toEqual(["kept"]);
    expect(world.tables.table("googleCalendarDeletionQueue")).toEqual([]);
  });

  it("goes on after a failed removal, keeps it queued, and fails the run", async () => {
    for (const name of ["refused", "other"]) {
      await world.addRequest(name);
      await world.publish(name);
    }
    await world.sync();
    await world.unpublish("refused");
    await world.unpublish("other");
    world.failOn = (step) => step === "DELETE private refused";
    for (const _hour of [1, 2]) {
      await expect(world.sync()).rejects.toThrow("removals failed and stay queued: 1");
      expect(world.shown("private")).toEqual(["refused"]);
      expect(world.shown("public")).toEqual([]);
      expect(world.queued("private", "refused")).toBe(true);
      expect(world.tables.table("googleCalendarDeletionQueue")).toHaveLength(1);
    }
    expect(console.error).toHaveBeenCalledTimes(2);

    world.failOn = undefined;
    await world.sync();
    expect(world.shown("private")).toEqual([]);
    expect(world.tables.table("googleCalendarDeletionQueue")).toEqual([]);
  });

  it("stops before the removals when writing a copy fails", async () => {
    for (const name of ["live", "cancelled"]) {
      await world.addRequest(name);
      await world.publish(name);
    }
    await world.sync();
    await world.unpublish("cancelled");
    world.failOn = (step) => step === "PUT public live";
    await expect(world.sync()).rejects.toThrow("Failed to update");
    expect(world.cancelledWithoutRemoval("cancelled")).toEqual([]);
    expect(world.queued("private", "cancelled")).toBe(true);
  });

  it("removes an event cancelled or deleted at any moment of a sync with the next one", async () => {
    for (const edit of ["unpublish", "remove"] as const) {
      for (let moment = 0; ; moment += 1) {
        world = new World();
        world.install();
        await world.addRequest("event");
        await world.publish("event");
        let editedBefore = "";
        world.before = async (step, index) => {
          if (index !== moment || editedBefore) return;
          editedBefore = step;
          await world[edit]("event");
        };
        await world.sync();
        if (!editedBefore) {
          expect(moment).toBe(world.steps.length);
          break;
        }
        expect(world.cancelledWithoutRemoval("event"), `${edit} before ${editedBefore}`).toEqual([]);
        await world.sync();
        for (const calendar of calendars) {
          expect(world.shown(calendar), `${edit} before ${editedBefore}`).toEqual([]);
        }
        expect(world.tables.table("googleCalendarDeletionQueue")).toEqual([]);
      }
    }
  });

  it("counts a copy that Google already deleted as removed", async () => {
    await world.addRequest("event");
    await world.publish("event");
    await world.sync();
    await world.unpublish("event");
    await world.sync();
    await world.publish("event");
    await world.unpublish("event");
    await world.sync();
    expect(world.steps).toContain("DELETE private event");
    expect(world.tables.table("googleCalendarDeletionQueue")).toEqual([]);
  });

  it("removes a deleted internal event from the private calendar only", async () => {
    const id = await world.addInternal("internal");
    await world.sync();
    expect(world.shown("public")).toEqual([]);
    await world.removeInternal(id);
    await world.sync();
    expect(world.shown("private")).toEqual([]);
    expect(world.steps.filter((step) => step.startsWith("DELETE"))).toEqual(["DELETE private internal"]);
  });

  it("shows a live event after a sync, whatever moment it was unpublished and republished", async () => {
    await world.addRequest("event");
    await world.publish("event");
    await world.sync();
    let moment = 0;
    for (; ; moment += 1) {
      let edited = false;
      world.before = async (_step, index) => {
        if (index !== moment || edited) return;
        edited = true;
        await world.unpublish("event");
        await world.publish("event");
      };
      await world.sync();
      if (!edited) break;
      expect(world.shown("private"), `edit before call ${moment}`).toEqual(["event"]);
      expect(world.shown("public"), `edit before call ${moment}`).toEqual(["event"]);
    }
    expect(moment).toBe(world.steps.length);
  });
});

describe("an assumption the code does not guarantee", () => {
  it("distinct events can share one Google ID", () => {
    expect(generateGoogleCalendarEventId("published", "k17w")).toBe(
      generateGoogleCalendarEventId("published", "k179"),
    );
  });
});
