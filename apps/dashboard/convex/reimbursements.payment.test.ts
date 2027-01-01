import { ConvexError } from "convex/values";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./_generated/server", () => ({
  query: (definition: unknown) => definition,
  mutation: (definition: unknown) => definition,
}));

vi.mock("./permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./permissions")>();
  return {
    ...actual,
    requireAdminAccess: vi.fn(async (_ctx: unknown, logtoId: string) => ({
      logtoId,
    })),
  };
});

import { listAll, startPayment, updatePaymentDetails } from "./reimbursements";

type AuditLog = { action: string; createdBy: string; timestamp: number };

type Reimbursement = {
  _id: string;
  status: string;
  submittedBy: string;
  auditLogs?: AuditLog[];
  paymentDetails?: { confirmationNumber: string };
};

type PaymentOfficer = { officerId: string; officerName: string; since: number };

type Handler = {
  handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown>;
};

const NAMES: Record<string, string> = {
  eve: "Eve Executive",
  tia: "Tia Treasurer",
  mia: "Mia Member",
};

let request: Reimbursement;

const ctx = {
  db: {
    get: async () => structuredClone(request),
    patch: async (_id: string, changes: Partial<Reimbursement>) => {
      request = { ...request, ...structuredClone(changes) };
    },
    query: (table: string) => ({
      collect: async () =>
        table === "reimbursements" ? [structuredClone(request)] : [],
      withIndex: (
        _index: string,
        range: (q: { eq: (field: string, value: string) => string }) => string,
      ) => {
        const logtoId = range({ eq: (_field, value) => value });
        return {
          first: async () =>
            NAMES[logtoId] ? { logtoId, name: NAMES[logtoId] } : null,
        };
      },
    }),
  },
};

const call = (fn: unknown, officer: string, args = {}) =>
  (fn as Handler).handler(ctx, {
    logtoId: officer,
    authToken: "token",
    id: "reimbursements:1",
    ...args,
  });

const start = (officer: string, takeOverFrom?: PaymentOfficer) =>
  call(startPayment, officer, {
    takeOverFrom: takeOverFrom && {
      officerId: takeOverFrom.officerId,
      since: takeOverFrom.since,
    },
  });

const record = (officer: string) =>
  call(updatePaymentDetails, officer, {
    paymentDetails: {
      confirmationNumber: `ZELLE-${officer}`,
      paymentDate: 0,
      amountPaid: 50,
    },
  });

async function shownOfficer() {
  const [row] = (await call(listAll, "ada")) as {
    paymentOfficer?: PaymentOfficer;
  }[];
  return row.paymentOfficer;
}

async function refusal(attempt: Promise<unknown>) {
  const error = await attempt.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

describe("two officers paying one reimbursement", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000 });
    request = {
      _id: "reimbursements:1",
      status: "approved",
      submittedBy: "mia",
      auditLogs: [
        { action: "submitted", createdBy: "mia", timestamp: 1 },
        {
          action: "status_changed_to_approved",
          createdBy: "tia",
          timestamp: 2,
        },
      ],
    };
    return () => vi.useRealTimers();
  });

  it("tells the second officer who already paid", async () => {
    await record("eve");

    expect(await refusal(record("tia"))).toMatch(
      /already paid.*Eve Executive/,
    );
    expect(request.paymentDetails?.confirmationNumber).toBe("ZELLE-eve");
  });

  it("lets only the first officer start, and shows the others who and when", async () => {
    expect(await shownOfficer()).toBeUndefined();

    await start("eve");

    expect(await refusal(start("tia"))).toContain("Eve Executive");
    expect(await shownOfficer()).toEqual({
      officerId: "eve",
      officerName: "Eve Executive",
      since: 1_000,
    });
  });

  it("refuses a payment record from an officer who does not hold the payment", async () => {
    await start("eve");

    expect(await refusal(record("tia"))).toContain("Eve Executive");
    expect(request.status).toBe("approved");

    await record("eve");
    expect(request.status).toBe("paid");
  });

  it("keeps the first start time when the same officer starts again", async () => {
    await start("eve");
    vi.setSystemTime(9_000);
    await start("eve");

    expect((await shownOfficer())?.since).toBe(1_000);
  });

  it("moves the payment to an officer who takes over the payment they were shown", async () => {
    await start("eve");
    vi.setSystemTime(2_000);
    await start("tia", await shownOfficer());

    expect(await shownOfficer()).toMatchObject({
      officerId: "tia",
      since: 2_000,
    });
    expect(await refusal(record("eve"))).toContain("Tia Treasurer");
  });

  it("refuses a takeover when a third officer took over first", async () => {
    await start("eve");
    const shown = await shownOfficer();
    vi.setSystemTime(2_000);
    await start("tia", shown);

    expect(await refusal(start("ada", shown))).toContain("Tia Treasurer");
  });

  it("does not start a payment that is already paid", async () => {
    await record("eve");

    expect(await refusal(start("tia"))).toMatch(/already paid.*Eve Executive/);
  });

  it("accepts a payment nobody started, as a tab from an older release sends it", async () => {
    await record("eve");

    expect(request.status).toBe("paid");
  });

  it("reads a paid record with no audit log", async () => {
    await record("eve");
    request.auditLogs = undefined;

    expect(await shownOfficer()).toBeUndefined();
    expect(await refusal(record("tia"))).toMatch(/already paid/);
  });
});
