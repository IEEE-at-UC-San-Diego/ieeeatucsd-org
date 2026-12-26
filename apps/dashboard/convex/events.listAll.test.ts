import { afterEach, describe, expect, it, vi } from "vitest";
import { listAll } from "./events";

vi.mock("./_generated/server", () => ({
  query: (definition: unknown) => definition,
  mutation: (definition: unknown) => definition,
}));

const args = { logtoId: "officer", authToken: "" };
const { handler } = listAll as unknown as {
  handler: (
    ctx: unknown,
    input: typeof args & { omitCalendarMetadata?: boolean },
  ) => Promise<Record<string, unknown>[]>;
};

const events = [
  { _id: "workshop", published: true, requestedUser: args.logtoId },
  { _id: "draft", published: false, attendees: ["legacy"] },
];
const ctx = {
  auth: { getUserIdentity: async () => ({ subject: args.logtoId }) },
  db: {
    query: (table: string) => ({
      collect: async () => events,
      withIndex: () => ({
        first: async () => ({
          role: "General Officer",
          name: "Organizer",
          status: "active",
        }),
        collect: async () => {
          expect(table).toBe("attendees");
          return [];
        },
      }),
    }),
  },
};

describe("events.listAll", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([true, false])(
    "only omits calendar fields on request (configured: %s)",
    async (configured) => {
      const publicId = configured ? "public@example.org" : undefined;
      const privateId = configured ? "private@example.org" : undefined;
      vi.stubEnv("PUBLIC_GOOGLE_CALENDAR_ID", publicId);
      vi.stubEnv("PRIVATE_GOOGLE_CALENDAR_ID", privateId);

      const full = await handler(ctx, args);
      expect(
        await handler(ctx, { ...args, omitCalendarMetadata: false }),
      ).toStrictEqual(full);
      expect(full[0].publicGoogleCalendarId).toBe(publicId ?? null);
      expect(full[1]).not.toHaveProperty("publicGoogleCalendarId");
      for (const event of full) {
        expect(event.privateGoogleCalendarId).toBe(privateId ?? null);
      }

      const compact = await handler(ctx, {
        ...args,
        omitCalendarMetadata: true,
      });
      expect(compact).toStrictEqual(
        full.map((event) =>
          Object.fromEntries(
            Object.entries(event).filter(
              ([key]) => !/^(public|private)Google/.test(key),
            ),
          ),
        ),
      );
    },
  );
});
