import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EVENT_REQUEST_STATUSES } from "@convex/eventRequestTransition";
import * as events from "@convex/events";
import { requireCurrentUser } from "@convex/permissions";

vi.mock("@convex/_generated/server", () => ({
  query: (definition: unknown) => definition,
  mutation: (definition: unknown) => definition,
}));
vi.mock("@convex/permissions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requireCurrentUser: vi.fn(),
}));

type Listing = { status: string; published: boolean; isDraft: boolean };
type Step = [
  role: string,
  owner: boolean,
  call: string,
  arg: string,
  from: string,
  fromPublished: boolean,
  fromDraft: boolean,
  to: string,
  toPublished: boolean,
  toDraft: boolean,
  queued: boolean,
];
type Handler = (ctx: unknown, args: Record<string, unknown>) => Promise<unknown>;

const modelSteps = JSON.parse(readFileSync(String(process.env.TLA_CHECK_STEPS), "utf8")) as Step[];
const handler = (fn: unknown) => (fn as { handler: Handler }).handler;
const auth = { logtoId: "caller", authToken: "token" };
const times = { startDate: 1_900_000_000_000, endDate: 1_900_000_600_000 };
const none: Listing = { status: "none", published: false, isDraft: false };
const deleted: Listing = { status: "deleted", published: false, isDraft: false };

const starts: Listing[] = [
  ...EVENT_REQUEST_STATUSES.map((status) => ({
    status,
    published: status === "completed",
    isDraft: status === "draft",
  })),
  { status: "approved", published: true, isDraft: false },
  { status: "declined", published: true, isDraft: false },
];

const calls: { call: string; arg: string; run: (ctx: unknown) => Promise<unknown> }[] = [
  ...[
    { arg: "details", patch: { eventName: "New name" } },
    { arg: "published", patch: { published: true } },
    { arg: "unpublished", patch: { published: false } },
  ].map(({ arg, patch }) => ({
    call: "update",
    arg,
    run: (ctx: unknown) => handler(events.update)(ctx, { ...auth, id: "events:1", ...patch }),
  })),
  ...EVENT_REQUEST_STATUSES.map((status) => ({
    call: "updateStatus",
    arg: status,
    run: (ctx: unknown) => handler(events.updateStatus)(ctx, { ...auth, id: "events:1", status }),
  })),
  {
    call: "remove",
    arg: "none",
    run: (ctx) => handler(events.remove)(ctx, { ...auth, id: "events:1" }),
  },
];
const creates = [
  { arg: "draft", args: { isDraft: true } },
  { arg: "request", args: {} },
  { arg: "published", args: { published: true } },
].map(({ arg, args }) => ({
  call: "create",
  arg,
  run: (ctx: unknown) =>
    handler(events.create)(ctx, {
      ...auth,
      ...times,
      eventName: "Event",
      eventDescription: "",
      location: "EBU1",
      ...args,
    }),
}));

function table(start: Listing, owner: boolean) {
  const state = { row: start, queued: false };
  const stored = { _id: "events:1", requestedUser: owner ? "caller" : "someone", ...times };
  const read = (row: object) => {
    const { status, published, isDraft } = { ...state.row, ...row } as Listing;
    state.row = { status, published, isDraft };
  };
  return {
    state,
    ctx: {
      db: {
        get: async () => ({ ...stored, ...state.row }),
        patch: async (_id: string, patch: object) => read(patch),
        delete: async () => {
          state.row = deleted;
        },
        insert: async (name: string, row: object) => {
          if (name === "events") read(row);
          else state.queued = true;
          return `${name}:1`;
        },
      },
    },
  };
}

async function codeSteps() {
  const steps: Step[] = [];
  for (const role of ["Member", "General Officer", "Executive Officer", "Administrator"]) {
    for (const owner of [true, false]) {
      vi.mocked(requireCurrentUser).mockResolvedValue({ role, logtoId: "caller" } as never);
      const attempts = [
        ...(owner ? creates.map((call) => ({ call, start: none })) : []),
        ...starts.flatMap((start) => calls.map((call) => ({ call, start }))),
      ];
      for (const { call, start } of attempts) {
        const { state, ctx } = table(start, owner);
        try {
          await call.run(ctx);
        } catch {
          expect(state, `${role} ${call.call} ${call.arg} wrote, then threw`).toEqual({
            row: start,
            queued: false,
          });
          continue;
        }
        steps.push([
          role,
          owner,
          call.call,
          call.arg,
          start.status,
          start.published,
          start.isDraft,
          state.row.status,
          state.row.published,
          state.row.isDraft,
          state.queued,
        ]);
      }
    }
  }
  return steps;
}

function difference(code: Step[], model: Step[]) {
  const inCode = new Set(code.map((step) => step.join(" | ")));
  const inModel = new Set(model.map((step) => step.join(" | ")));
  return {
    onlyTheCodeDoes: [...inCode].filter((step) => !inModel.has(step)),
    onlyTheModelDoes: [...inModel].filter((step) => !inCode.has(step)),
  };
}
const same = { onlyTheCodeDoes: [], onlyTheModelDoes: [] };

describe("the real mutations take the model's steps", () => {
  beforeEach(() => vi.mocked(requireCurrentUser).mockReset());

  it("accepts the same calls with the same result, for every role, row and call", async () => {
    const steps = await codeSteps();
    const administrator = modelSteps.filter((step) => step[0] === "Administrator");
    const executiveOfficer = administrator.map(
      (step) => ["Executive Officer", ...step.slice(1)] as Step,
    );
    expect(difference(steps, [...modelSteps, ...executiveOfficer])).toEqual(same);
  });
});

describe("known finding on the real code", () => {
  it("StatusChangeSetsListing: Unpublish on a row stored as approved and published changes nothing", async () => {
    vi.mocked(requireCurrentUser).mockResolvedValue({ role: "Administrator", logtoId: "caller" } as never);
    const { state, ctx } = table({ status: "approved", published: true, isDraft: false }, false);
    await handler(events.updateStatus)(ctx, { ...auth, id: "events:1", status: "approved" });
    expect(state).toEqual({
      row: { status: "approved", published: true, isDraft: false },
      queued: false,
    });
  });
});
