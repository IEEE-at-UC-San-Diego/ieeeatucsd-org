import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./_generated/server", () => ({
  query: (definition: unknown) => definition,
  mutation: (definition: unknown) => definition,
}));

import { create } from "./googleGroupAssignments";

type MutationHandler = {
  args: object;
  handler: (ctx: unknown, args: Record<string, unknown>) => Promise<unknown>;
};

function asMutation(value: unknown): MutationHandler {
  return value as MutationHandler;
}

describe("googleGroupAssignments.create auth", () => {
  beforeEach(() => {
    vi.stubEnv("CONVEX_SESSION_SECRET", "expected-server-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects calls without a matching serverSecret before touching the database", async () => {
    const ctx = { db: { insert: vi.fn() } };

    await expect(
      asMutation(create).handler(ctx, {
        serverSecret: "wrong-secret",
        email: "officer@ucsd.edu",
        googleGroup: "generalofficers@ieeeatucsd.org",
        role: "General Officer",
        success: true,
      }),
    ).rejects.toThrow(/Unauthorized/);

    expect(ctx.db.insert).not.toHaveBeenCalled();
  });

  it("inserts an audit row when serverSecret matches", async () => {
    const ctx = { db: { insert: vi.fn(async () => "gg:1") } };

    await expect(
      asMutation(create).handler(ctx, {
        serverSecret: "expected-server-secret",
        email: "officer@ucsd.edu",
        googleGroup: "generalofficers@ieeeatucsd.org",
        role: "General Officer",
        success: true,
      }),
    ).resolves.toBe("gg:1");

    expect(ctx.db.insert).toHaveBeenCalledWith(
      "googleGroupAssignments",
      expect.objectContaining({
        email: "officer@ucsd.edu",
        googleGroup: "generalofficers@ieeeatucsd.org",
        role: "General Officer",
        success: true,
      }),
    );
    expect(Object.keys(asMutation(create).args)).toContain("serverSecret");
  });
});
