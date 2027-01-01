import { ConvexError } from "convex/values";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./_generated/server", () => ({
  query: (definition: unknown) => definition,
  mutation: (definition: unknown) => definition,
  internalMutation: (definition: unknown) => definition,
}));

vi.mock("./permissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./permissions")>();
  return { ...actual, requireAdminAccess: vi.fn() };
});

import { acceptPublic, create, resend, updateStatus } from "./officerInvitations";
import { requireAdminAccess, type UserRole } from "./permissions";

type Row = Record<string, unknown> & { _id: string };

const DAY = 24 * 60 * 60 * 1000;

function user(name: string, role: UserRole, overrides: Partial<Row> = {}): Row {
  return {
    _id: `users:${name}`,
    logtoId: `logto|${name}`,
    email: `${name}@example.com`,
    name,
    role,
    status: "active",
    ...overrides,
  };
}

function invitation(
  to: string,
  role: UserRole,
  from: string,
  overrides: Partial<Row> = {},
): Row {
  return {
    _id: "officerInvitations:1",
    name: to,
    email: `${to}@example.com`,
    role,
    position: "Webmaster",
    status: "pending",
    invitedBy: `logto|${from}`,
    invitedAt: Date.now(),
    expiresAt: Date.now() + DAY,
    ...overrides,
  };
}

function setup(...invitations: Row[]) {
  const tables: Record<string, Row[]> = {
    users: [
      user("member", "Member"),
      user("exec", "Executive Officer"),
      user("admin", "Administrator"),
      user("otherAdmin", "Administrator", { email: "other@example.com" }),
    ],
    officerInvitations: invitations,
  };
  const all = () => Object.values(tables).flat();
  const db = {
    query: (table: string) => ({
      withIndex: (
        _name: string,
        build: (q: { eq: (field: string, value: unknown) => unknown }) => unknown,
      ) => {
        let matches: Row[] = [];
        build({
          eq: (field, value) => {
            matches = tables[table].filter((row) => row[field] === value);
          },
        });
        return { first: async () => matches[0] ?? null };
      },
    }),
    get: async (id: string) => all().find((row) => row._id === id) ?? null,
    patch: async (id: string, patch: Partial<Row>) => {
      Object.assign(all().find((row) => row._id === id) ?? {}, patch);
    },
    insert: async (table: string, doc: Record<string, unknown>) => {
      const _id = `${table}:new`;
      tables[table].push({ ...doc, _id });
      return _id;
    },
  };
  const person = (name: string) => {
    const found = tables.users.find((row) => row._id === `users:${name}`);
    if (!found) throw new Error(`No user ${name}`);
    return found;
  };
  const run = (mutation: unknown, args: Record<string, unknown>) =>
    (
      mutation as {
        handler: (ctx: unknown, args: unknown) => Promise<unknown>;
      }
    ).handler({ db }, args);

  return {
    tables,
    person,
    send: (from: string, to: string, role: UserRole) => {
      vi.mocked(requireAdminAccess).mockResolvedValue(person(from) as never);
      return run(create, {
        name: to,
        email: `${to}@example.com`,
        role,
        position: "Webmaster",
      });
    },
    resend: (from: string) => {
      vi.mocked(requireAdminAccess).mockResolvedValue(person(from) as never);
      return run(resend, { id: "officerInvitations:1" });
    },
    markAccepted: (from: string) => {
      vi.mocked(requireAdminAccess).mockResolvedValue(person(from) as never);
      return run(updateStatus, {
        id: "officerInvitations:1",
        status: "accepted",
      });
    },
    accept: (email: string) =>
      run(acceptPublic, { id: "officerInvitations:1", email }),
  };
}

const ONLY_ADMINISTRATORS = "Only Administrators can assign the Administrator role";
const NOT_ADMINISTRATORS = "Executive Officers cannot modify Administrator accounts";
const INVITER_REFUSED = "The person who sent this invitation can't give you this role";

/** Production Convex hides the text of any other error class from the client. */
async function refusal(attempt: Promise<unknown>) {
  const error = await attempt.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(ConvexError);
  return (error as ConvexError<string>).data;
}

beforeEach(() => {
  vi.mocked(requireAdminAccess).mockReset();
});

describe("sending an invitation", () => {
  it("refuses an Executive Officer offering Administrator", async () => {
    const app = setup();
    expect(await refusal(app.send("exec", "member", "Administrator"))).toBe(
      ONLY_ADMINISTRATORS,
    );
    expect(app.tables.officerInvitations).toEqual([]);
  });

  it("refuses an Executive Officer offering an Administrator another role", async () => {
    const app = setup();
    expect(await refusal(app.send("exec", "admin", "Member"))).toBe(
      NOT_ADMINISTRATORS,
    );
    expect(app.tables.officerInvitations).toEqual([]);
  });

  it("finds the Administrator when the email is typed in another case", async () => {
    const app = setup();
    expect(await refusal(app.send("exec", "ADMIN", "Member"))).toBe(
      NOT_ADMINISTRATORS,
    );
  });

  it("lets an Administrator offer Administrator", async () => {
    const app = setup();
    await app.send("admin", "member", "Administrator");
    expect(app.tables.officerInvitations).toMatchObject([
      { role: "Administrator", status: "pending", invitedBy: "logto|admin" },
    ]);
  });

  it("lets an Executive Officer offer an ordinary role", async () => {
    const app = setup();
    await app.send("exec", "member", "General Officer");
    expect(app.tables.officerInvitations).toMatchObject([
      { role: "General Officer", status: "pending", invitedBy: "logto|exec" },
    ]);
  });
});

describe("resending an invitation", () => {
  it("refuses an Executive Officer resending an Administrator's offer of Administrator", async () => {
    const app = setup(invitation("member", "Administrator", "admin"));
    expect(await refusal(app.resend("exec"))).toBe(ONLY_ADMINISTRATORS);
    expect(app.tables.officerInvitations[0].resentAt).toBeUndefined();
  });

  it("refuses an Administrator resending an invitation its inviter could not send", async () => {
    const app = setup(invitation("member", "Administrator", "exec"));
    expect(await refusal(app.resend("admin"))).toContain(
      "Send a new invitation instead",
    );
    expect(app.tables.officerInvitations[0].resentAt).toBeUndefined();
  });

  it("lets an Administrator resend an Administrator's offer of Administrator", async () => {
    const app = setup(invitation("member", "Administrator", "admin"));
    await app.resend("otherAdmin");
    expect(app.tables.officerInvitations[0].resentAt).toBeTypeOf("number");
  });

  it("lets an Executive Officer resend an ordinary invitation", async () => {
    const app = setup(invitation("member", "General Officer", "exec"));
    await app.resend("exec");
    expect(app.tables.officerInvitations[0].resentAt).toBeTypeOf("number");
  });
});

describe("accepting an invitation that is already out", () => {
  it("refuses an Executive Officer's offer of Administrator", async () => {
    const app = setup(invitation("member", "Administrator", "exec"));
    expect(await refusal(app.accept("member@example.com"))).toContain(
      INVITER_REFUSED,
    );
    expect(app.person("member").role).toBe("Member");
    expect(app.tables.officerInvitations[0].status).toBe("pending");
  });

  it("refuses an Executive Officer's invitation to an Administrator", async () => {
    const app = setup(invitation("admin", "Member", "exec"));
    expect(await refusal(app.accept("admin@example.com"))).toContain(
      INVITER_REFUSED,
    );
    expect(app.person("admin").role).toBe("Administrator");
  });

  it("refuses when the invited person became an Administrator after it was sent", async () => {
    const app = setup(invitation("member", "General Officer", "exec"));
    app.person("member").role = "Administrator";
    expect(await refusal(app.accept("member@example.com"))).toContain(
      INVITER_REFUSED,
    );
    expect(app.person("member").role).toBe("Administrator");
  });

  it.each([
    ["became an Executive Officer", { role: "Executive Officer" }],
    ["became a Past Officer", { role: "Past Officer" }],
    ["was suspended", { status: "suspended" }],
    ["no longer has an account", { logtoId: "logto|gone" }],
  ])("refuses an Administrator offer when the inviter %s", async (_, change) => {
    const app = setup(invitation("member", "Administrator", "admin"));
    Object.assign(app.person("admin"), change);
    expect(await refusal(app.accept("member@example.com"))).toContain(
      INVITER_REFUSED,
    );
    expect(app.person("member").role).toBe("Member");
  });

  it("gives Administrator when an Administrator offered it", async () => {
    const app = setup(invitation("member", "Administrator", "admin"));
    await app.accept("member@example.com");
    expect(app.person("member").role).toBe("Administrator");
    expect(app.tables.officerInvitations[0].status).toBe("accepted");
  });

  it("gives an ordinary role an Executive Officer offered", async () => {
    const app = setup(invitation("member", "General Officer", "exec"));
    await app.accept("member@example.com");
    expect(app.person("member").role).toBe("General Officer");
    expect(app.tables.officerInvitations[0].status).toBe("accepted");
  });

  it("creates an account for someone who does not have one", async () => {
    const app = setup(invitation("new", "General Officer", "exec"));
    await app.accept("new@example.com");
    expect(app.person("new")).toMatchObject({
      email: "new@example.com",
      role: "General Officer",
    });
  });
});

describe("marking an invitation accepted", () => {
  it.each([
    ["an Executive Officer", "exec", "admin", ONLY_ADMINISTRATORS],
    ["an Administrator", "admin", "exec", "Send a new invitation instead"],
  ])("refuses %s when either person could not give the role", async (_, actor, inviter, message) => {
    const app = setup(invitation("member", "Administrator", inviter));
    expect(await refusal(app.markAccepted(actor))).toContain(message);
    expect(app.person("member").role).toBe("Member");
  });

  it("gives an ordinary role", async () => {
    const app = setup(invitation("member", "General Officer", "exec"));
    await app.markAccepted("exec");
    expect(app.person("member").role).toBe("General Officer");
  });
});
