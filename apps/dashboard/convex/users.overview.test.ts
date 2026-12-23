import { describe, expect, it, vi } from "vitest";
import type { FunctionReturnType } from "convex/server";
import type { api } from "./_generated/api";
import { getOverviewData } from "./users";

vi.mock("./_generated/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./_generated/server")>()),
  query: (definition: unknown) => definition,
}));

vi.mock("./permissions", () => ({
  requireCurrentUser: async (ctx: { user: unknown }) => ctx.user,
}));

const { handler } = getOverviewData as unknown as {
  handler: (ctx: unknown, args: unknown) => Promise<FunctionReturnType<typeof api.users.getOverviewData>>;
};

function member(_id: string, points?: number) {
  return {
    _id,
    logtoId: _id,
    name: _id,
    points,
    status: "active",
    signedUp: true,
    role: "Member",
    joinDate: 1,
  };
}

function attendance(eventId: string, timeCheckedIn: number, pointsEarned = 1) {
  return { eventId, timeCheckedIn, pointsEarned };
}

function claim(title: string, _creationTime: number, status = "submitted") {
  return { title, _creationTime, status };
}

async function overview({
  user = member("me"),
  users = [user],
  attendees = [],
  reimbursements = [],
}: {
  user?: ReturnType<typeof member>;
  users?: ReturnType<typeof member>[];
  attendees?: ReturnType<typeof attendance>[];
  reimbursements?: ReturnType<typeof claim>[];
}) {
  const tables = { users, attendees, reimbursements };
  let pending = 0;
  let peak = 0;
  const get = vi.fn(async (id: string) => {
    peak = Math.max(peak, ++pending);
    await Promise.resolve();
    pending--;
    return id === "missing" ? null : { eventName: id };
  });
  const db = {
    get,
    query(table: keyof typeof tables) {
      return {
        withIndex() {
          return this;
        },
        collect: async () => tables[table],
      };
    },
  };
  const data = await handler({ db, user }, { logtoId: user.logtoId, authToken: "token" });
  return { data, reads: get.mock.calls.flat(), peak };
}

describe("users.getOverviewData", () => {
  it("preserves the full response, event fallbacks and stable order within and across activity types", async () => {
    const { data } = await overview({
      attendees: [attendance("Workshop", 5, 3), attendance("missing", 2, 2), attendance("", 5, 4)],
      reimbursements: [
        claim("Lunch", 5, "paid"),
        claim("Print", 5, "approved"),
        claim("Parts", 6, "declined"),
      ],
    });

    expect(data).toStrictEqual({
      user: { name: "me", points: 0, eventsAttended: 0, role: "Member", joinDate: 1, signedUp: true },
      rank: 1,
      totalMembers: 1,
      pointsHistory: [
        { date: 2, points: 2, cumulative: 2 },
        { date: 5, points: 3, cumulative: 5 },
        { date: 5, points: 4, cumulative: 9 },
      ],
      recentActivity: [
        { type: "reimbursement", title: "Reimbursement Submitted", description: "Parts", date: 6 },
        { type: "event", title: "Attended Event", description: "Workshop", date: 5, points: 3 },
        { type: "event", title: "Attended Event", description: "Event", date: 5, points: 4 },
        { type: "reimbursement", title: "Reimbursement Paid", description: "Lunch", date: 5 },
        { type: "reimbursement", title: "Reimbursement Approved", description: "Print", date: 5 },
        { type: "event", title: "Attended Event", description: "Event", date: 2, points: 2 },
      ],
      reimbursementStats: { submitted: 3, approved: 2 },
    });
  });

  it.each([0, 3, 10])(
    "only reads visible events concurrently with %i newer reimbursements",
    async (count) => {
      const attendees = Array.from({ length: 1000 }, (_, i) => attendance(String(i), i));
      // The first event wins a tie at the cutoff, even over a reimbursement.
      const cutoff = 990 + count;
      attendees.unshift(attendance("first", cutoff));
      const reimbursements = Array.from({ length: count }, (_, i) => claim(String(i), 2000 + i));
      reimbursements.push(claim("older", cutoff, "approved"));

      const { data, reads, peak } = await overview({ attendees, reimbursements });
      const visible = attendees
        .filter((a) => a.timeCheckedIn > cutoff)
        .reverse()
        .map((a) => a.eventId);
      if (count < 10) visible.push("first");
      expect(data.recentActivity).toHaveLength(10);
      expect(data.recentActivity.slice(count).map((a) => a.description)).toEqual(visible);
      expect(reads).toEqual(visible);
      expect(peak).toBe(10 - count);
      expect(data.pointsHistory).toHaveLength(1001);
      expect(data.pointsHistory.at(-1)?.cumulative).toBe(1001);
      expect(data.reimbursementStats).toEqual({ submitted: count + 1, approved: 1 });
    },
  );

  it("matches stable leaderboard ranks for tied, missing, negative and ineligible scores", async () => {
    const users = [
      member("zero", 0),
      { ...member("inactive", 100), status: "inactive" },
      member("first", 5),
      member("negative", -1),
      member("missing"),
      { ...member("unsigned", 100), signedUp: false },
      member("second", 5),
      member("highest", 10),
    ];
    const active = users
      .filter((u) => u.signedUp && u.status === "active")
      .sort((a, b) => (b.points || 0) - (a.points || 0));
    for (const user of users) {
      const { data } = await overview({ users, user });
      expect(data.rank).toBe(active.indexOf(user) + 1);
      expect(data.totalMembers).toBe(active.length);
    }
  });
});
