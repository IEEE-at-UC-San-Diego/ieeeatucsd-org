import { act, cleanup, configure, fireEvent, render, screen, within } from "@testing-library/react";
import { type FunctionReference, getFunctionName } from "convex/server";
import { type ComponentType, useSyncExternalStore } from "react";
import { vi } from "vitest";
import * as events from "@convex/events";
import { ConfirmProvider } from "@/components/dashboard/ConfirmDialog";
import { Route } from "@/routes/_dashboard/manage-events";
import { ConvexTables, handlerOf } from "./convexTables";

vi.mock("@convex/_generated/server", () => ({
  query: (definition: unknown) => definition,
  mutation: (definition: unknown) => definition,
}));
vi.mock("@convex/permissions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requireCurrentUser: async () => ({ role: "General Officer", logtoId: "officer" }),
}));
vi.mock("@/hooks/usePermissions", () => ({
  usePermissions: () => ({
    hasOfficerAccess: true,
    hasAdminAccess: false,
    canViewVcoPipeline: false,
    logtoId: "officer",
    user: { name: "Officer", email: "officer@example.com" },
    getAuthHeaders: () => ({}),
    isLoading: false,
  }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ getAuthHeaders: () => ({}) }) }));
vi.mock("@/hooks/useAuthedConvex", () => ({
  useAuthedQuery: (reference: FunctionReference<"query">) => backend.useQuery(reference),
  useAuthedMutation: (reference: FunctionReference<"mutation">) => backend.mutation(reference),
}));
vi.mock("@/lib/send-notification", () => ({ sendNotification: () => {} }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useBlocker: () => {},
}));

configure({ getElementError: (message) => new Error(message?.split("\n")[0]) });

type Call = {
  name: string;
  succeed: () => Promise<void>;
  fail: (message?: string) => Promise<void>;
};

/** Runs the real event mutations, each one when the test answers it. */
class Backend {
  tables = new ConvexTables();
  calls: Call[] = [];
  private version = 0;
  private listeners = new Set<() => void>();
  private list: { version: number; events: object[] } = { version: -1, events: [] };
  private mutations = new Map<string, (args: Record<string, unknown>) => Promise<unknown>>();

  useQuery(reference: FunctionReference<"query">) {
    const name = getFunctionName(reference);
    return useSyncExternalStore(
      (listener) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
      },
      () => (name === "events:listAll" ? this.events() : undefined),
    );
  }

  private events() {
    if (this.list.version !== this.version) {
      const rows = this.tables.table("events").map((row) => ({ ...row }));
      this.list = { version: this.version, events: rows };
    }
    return this.list.events;
  }

  changed() {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }

  mutation(reference: FunctionReference<"mutation">) {
    const name = getFunctionName(reference).replace("events:", "");
    const known = this.mutations.get(name);
    if (known) return known;
    const mutation = (args: Record<string, unknown>) =>
      name === "generateUploadUrl"
        ? Promise.resolve("https://storage.example.com/upload")
        : new Promise<unknown>((resolve, reject) => {
            const answer = (work: () => Promise<unknown>) =>
              act(async () => {
                this.calls = this.calls.filter((other) => other !== call);
                await work().then(resolve, reject);
                this.changed();
              });
            const call: Call = {
              name,
              succeed: () =>
                answer(() =>
                  handlerOf(events[name as keyof typeof events])(this.tables, {
                    ...args,
                    authToken: "token",
                  }),
                ),
              fail: (message = "Auth token expired") =>
                answer(() => Promise.reject(new Error(message))),
            };
            this.calls.push(call);
          });
    this.mutations.set(name, mutation);
    return mutation;
  }

  /** The oldest unanswered call, which must be the named mutation. */
  next(name: string): Call {
    const call = this.calls[0];
    if (call?.name !== name) {
      throw new Error(`Expected ${name} next, got ${call?.name ?? "no call"}`);
    }
    return call;
  }

  addEvent(fields: Record<string, unknown>) {
    const _id = `events:${fields.eventName}`;
    this.tables.table("events").push({
      _id,
      requestedUser: "officer",
      eventDescription: "Description",
      eventType: "social",
      location: "EBU1",
      eventCode: "CODE",
      status: "draft",
      published: false,
      isDraft: true,
      startDate: Date.parse("2027-02-01T18:00:00Z"),
      endDate: Date.parse("2027-02-01T20:00:00Z"),
      ...fields,
    });
    return _id;
  }

  event(name: string) {
    return this.tables.table("events").find((row) => row.eventName === name);
  }
}

let backend: Backend;

/** The real Manage Events page over the real event mutations. */
export function openManageEvents(stored: Record<string, unknown>[] = []) {
  cleanup();
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = () => {};
  backend = new Backend();
  for (const event of stored) backend.addEvent(event);
  const search = Route.options.validateSearch as unknown as { parse: (value: object) => object };
  const values = search.parse({});
  Object.assign(Route, { useSearch: () => values, useNavigate: () => () => {} });
  const Page = Route.options.component as ComponentType;
  render(
    <ConfirmProvider>
      <Page />
    </ConfirmProvider>,
  );
  return backend;
}

export async function click(name: string | RegExp, role = "button") {
  await act(async () => {
    fireEvent.click(screen.getAllByRole(role, { name })[0]);
  });
}

async function pressEnter(element: HTMLElement) {
  await act(async () => {
    fireEvent.keyDown(element, { key: "Enter" });
  });
}

/** Picks an entry in the list's menu for one event. */
export async function chooseFor(event: string, item: "Edit" | "Delete") {
  await pressEnter(screen.getByRole("button", { name: `More actions for ${event}` }));
  await click(item, "menuitem");
}

export async function select(label: RegExp, option: string) {
  await pressEnter(screen.getByLabelText(label));
  await click(option, "option");
}

export const field = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label);

export async function type(label: RegExp, value: string) {
  await act(async () => {
    fireEvent.change(field(label), { target: { value } });
  });
}

/** The title of the open screen, or null when only the list is showing. */
export function openScreen() {
  const dialog = screen.queryByRole("dialog");
  return dialog && within(dialog).getAllByRole("heading")[0].textContent;
}

export const prompt = () =>
  screen.queryByRole("alertdialog")?.querySelector("h2")?.textContent ?? null;
