import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as events from "./events";

vi.mock("./_generated/server", () => ({
  query: (definition: object) => ({ ...definition, kind: "query" }),
  mutation: (definition: object) => ({ ...definition, kind: "mutation" }),
}));

type Row = Record<string, unknown> & { _id: string };
type Endpoint = {
  kind: "query" | "mutation";
  handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown>;
};

const NOW = Date.parse("2027-01-19T18:30:00.000Z");
const HOUR = 3_600_000;
const CODE = "SOLDER-26";

const publicQueries = Object.entries(
  events as unknown as Record<string, Endpoint>,
).filter(([, endpoint]) => endpoint.kind === "query");
const { handler: checkIn } = events.checkIn as unknown as Endpoint;

function eventRow(fields: Partial<Row> = {}): Row {
  return {
    _id: "events:workshop",
    _creationTime: 0,
    eventName: "Workshop",
    eventDescription: "Soldering",
    eventCode: CODE,
    location: "Jacobs Hall",
    pointsToReward: 10,
    startDate: NOW - HOUR,
    endDate: NOW + HOUR,
    published: true,
    status: "approved",
    requestedUser: "member",
    ...fields,
  };
}

function context(role: string, event: Row) {
  const tables: Record<string, Row[]> = {
    users: [
      { _id: "users:caller", logtoId: "member", role, status: "active", points: 5 },
    ],
    events: [event],
    attendees: [],
  };
  const insert = vi.fn(async (table: string, row: object) => {
    tables[table].push({ _id: `${table}:new`, ...row });
  });
  const patch = vi.fn(async () => undefined);

  function select(rows: Row[]) {
    return {
      withIndex(_index: string, range: (q: unknown) => unknown) {
        let matches = rows;
        const q = {
          eq(field: string, value: unknown) {
            matches = matches.filter((row) => row[field] === value);
            return q;
          },
        };
        range(q);
        return select(matches);
      },
      filter: () => select(rows),
      collect: async () => rows,
      first: async () => rows[0] ?? null,
    };
  }

  return {
    auth: { getUserIdentity: async () => ({ subject: "member" }) },
    db: {
      query: (table: string) => select(tables[table]),
      get: async (id: string) =>
        Object.values(tables)
          .flat()
          .find((row) => row._id === id) ?? null,
      insert,
      patch,
    },
  };
}

const caller = { logtoId: "member", authToken: "" };

async function read(endpoint: Endpoint, role: string) {
  const ctx = context(role, eventRow());
  const args = { ...caller, id: "events:workshop", eventCode: CODE };
  try {
    return JSON.stringify(await endpoint.handler(ctx, args)) ?? "";
  } catch (error) {
    expect(String(error)).toContain("Insufficient permissions");
    return "";
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("event check-in codes", () => {
  it.each(publicQueries)(
    "keeps the code out of %s for a member",
    async (_name, endpoint) => {
      expect(await read(endpoint, "Member")).not.toContain(CODE);
    },
  );

  it("still shows officers the code in listAll", async () => {
    const listAll = events.listAll as unknown as Endpoint;
    expect(await read(listAll, "General Officer")).toContain(CODE);
  });
});

describe("events.checkIn", () => {
  it("awards points for the right code", async () => {
    const ctx = context("Member", eventRow());

    await expect(
      checkIn(ctx, {
        ...caller,
        eventId: "events:workshop",
        eventCode: "solder 26",
      }),
    ).resolves.toEqual({ points: 10 });
    expect(ctx.db.insert).toHaveBeenCalledOnce();
    expect(ctx.db.patch).toHaveBeenCalledWith("users:caller", {
      points: 15,
      eventsAttended: 1,
    });
  });

  it.each([{ eventId: "events:workshop" }, {}])(
    "accepts no code for an event without a saved one (%o)",
    async (target) => {
      const ctx = context("Member", eventRow({ eventCode: undefined }));

      await expect(
        checkIn(ctx, { ...caller, ...target, eventCode: "EVENT-RKSHOP" }),
      ).rejects.toThrow(/event code/);
      expect(ctx.db.insert).not.toHaveBeenCalled();
      expect(ctx.db.patch).not.toHaveBeenCalled();
    },
  );
});
