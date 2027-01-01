/**
 * @vitest-environment jsdom
 */
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  chooseFor,
  click,
  openManageEvents,
  openScreen,
  prompt,
} from "../../../tools/tla-check/manageEventsPage";

type Kind = "invoice" | "room file";
type Request = { url: string; answer: (response: Response) => void; lose: () => void };

const PICKER = { invoice: "Upload invoice file", "room file": "Room booking files" };
const STEPS_TO_SECTION = { invoice: 3, "room file": 1 };
const KINDS: Kind[] = ["invoice", "room file"];

let convex: ReturnType<typeof openManageEvents>;
let requests: Request[];

beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    "fetch",
    (url: string) =>
      new Promise<Response>((answer, reject) => {
        requests.push({ url, answer, lose: () => reject(new Error("Connection lost")) });
      }),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
  const open = { status: "submitted", willOrHaveRoomBooking: true };
  convex = openManageEvents([
    { eventName: "First", ...open },
    { eventName: "Second", ...open },
  ]);
});

const times = async (count: number, name: string) => {
  for (let i = 0; i < count; i++) await click(name);
};
const picker = (kind: Kind) => screen.getByLabelText<HTMLInputElement>(PICKER[kind]);

async function openSection(kind: Kind, event = "First") {
  await chooseFor(event, "Edit");
  await times(STEPS_TO_SECTION[kind], "Next");
}

async function startUpload(kind: Kind, name: string) {
  await act(async () => {
    const file = new File(["%PDF-1.4"], `${name}.pdf`, { type: "application/pdf" });
    fireEvent.change(picker(kind), { target: { files: [file] } });
  });
}

/** Answers the oldest request to this address once the page has sent it. */
async function take(address: string) {
  const index = await vi.waitFor(() => {
    const found = requests.findIndex(({ url }) => url.endsWith(address));
    expect(found).not.toBe(-1);
    return found;
  });
  return requests.splice(index, 1)[0];
}

async function answer(address: string, body: object) {
  const request = await take(address);
  await act(async () => request.answer(Response.json(body)));
}

async function finishUpload(kind: Kind, storageId: string) {
  await answer("/upload", { storageId });
  if (kind === "invoice") {
    await answer("/api/parse-invoice", { success: true, data: { vendor: storageId } });
  }
}

/** Submits from any step and returns the files stored for the request. */
async function submit(kind: Kind, event = "First") {
  while (!screen.queryByRole("button", { name: "Update Request" })) await click("Next");
  await click("Update Request");
  await convex.next("update").succeed();
  return storedFiles(kind, event);
}

function storedFiles(kind: Kind, event: string) {
  const row = convex.event(event) as Record<string, unknown>;
  if (kind === "room file") return row.roomBookingFiles;
  return (row.invoices as { vendor: string; invoiceFile?: string }[]).map(
    ({ vendor, invoiceFile }) => invoiceFile ?? vendor,
  );
}

const removeButtons = () => screen.getAllByRole("button", { name: /^Remove / });

describe("the real upload sections take the model's steps", () => {
  it.each(KINDS)("%s: one upload at a time, listed when it finishes", async (kind) => {
    await openSection(kind);
    await startUpload(kind, "a");
    expect(picker(kind).disabled).toBe(true);
    await startUpload(kind, "b");
    await finishUpload(kind, "a");
    expect(requests).toEqual([]);
    expect(picker(kind).disabled).toBe(false);
    await startUpload(kind, "b");
    await finishUpload(kind, "b");
    expect(await submit(kind)).toEqual(["a", "b"]);
  });

  it("invoice: a failed upload shows a message and is not listed", async () => {
    await openSection("invoice");
    await startUpload("invoice", "a");
    const request = await take("/upload");
    await act(async () => request.lose());
    expect(screen.getByText(/Failed to upload file/)).toBeTruthy();
    expect(await submit("invoice")).toEqual([]);
  });

  it("invoice: a scan that reads nothing still lists the file", async () => {
    await openSection("invoice");
    await startUpload("invoice", "a");
    await answer("/upload", { storageId: "a" });
    await answer("/api/parse-invoice", { success: false });
    expect(await submit("invoice")).toEqual(["a"]);
  });

  it.each(KINDS)("%s: Remove asks, then drops that item only", async (kind) => {
    await openSection(kind);
    for (const name of ["a", "b"]) {
      await startUpload(kind, name);
      await finishUpload(kind, name);
    }
    await act(async () => fireEvent.click(removeButtons()[0]));
    expect(prompt()).toMatch(/^Remove/);
    await act(async () => fireEvent.click(removeButtons()[0]));
    expect(await submit(kind)).toEqual(["b"]);
  });
});

describe("known findings on the real code", () => {
  it.each(KINDS)(
    "SubmittedRequestHasEveryUpload: %s still uploading at Submit is left out",
    async (kind) => {
      await openSection(kind);
      await startUpload(kind, "a");
      expect(await submit(kind)).toEqual([]);
      await finishUpload(kind, "a");
      expect(storedFiles(kind, "First")).toEqual([]);
    },
  );

  it.each(KINDS)("ListedItemsStay: %s is lost to an open Remove dialog", async (kind) => {
    await openSection(kind);
    await startUpload(kind, "a");
    await finishUpload(kind, "a");
    await startUpload(kind, "b");
    await act(async () => fireEvent.click(removeButtons()[0]));
    await finishUpload(kind, "b");
    await act(async () => fireEvent.click(removeButtons()[0]));
    expect(await submit(kind)).toEqual([]);
  });

  it("ListedItemsStay: an invoice is lost to an upload from an earlier visit", async () => {
    await openSection("invoice");
    await startUpload("invoice", "a");
    await click("Next");
    await click("Back");
    await startUpload("invoice", "b");
    const [first, second] = [await take("/upload"), await take("/upload")];
    await act(async () => second.answer(Response.json({ storageId: "b" })));
    await answer("/api/parse-invoice", { success: false });
    await act(async () => first.answer(Response.json({ storageId: "a" })));
    await answer("/api/parse-invoice", { success: false });
    expect(await submit("invoice")).toEqual(["a"]);
  });

  it.each(KINDS)("RemovedItemsStayRemoved: %s returns when an upload finishes", async (kind) => {
    await openSection(kind);
    await startUpload(kind, "a");
    await finishUpload(kind, "a");
    await startUpload(kind, "b");
    if (kind === "invoice") {
      await click("Next");
      await click("Back");
    }
    await act(async () => fireEvent.click(removeButtons()[0]));
    await act(async () => fireEvent.click(removeButtons()[0]));
    await finishUpload(kind, "b");
    expect(await submit(kind)).toEqual(["a", "b"]);
  });

  it.each(KINDS)("FilesStayInTheirRequest: %s lands in the next request", async (kind) => {
    await openSection(kind);
    await startUpload(kind, "a");
    await click("Cancel");
    expect([openScreen(), prompt()]).toEqual([null, null]);
    await openSection(kind, "Second");
    await finishUpload(kind, "a");
    expect(await submit(kind, "Second")).toEqual(["a"]);
    expect(convex.event("Second")?.eventName).toBe("Second");
  });

  it("FailedUploadIsShown: a failed room file shows nothing", async () => {
    await openSection("room file");
    await startUpload("room file", "a");
    const request = await take("/upload");
    const before = screen.getByRole("dialog").textContent?.replace("Uploading room booking files…", "");
    await act(async () => request.answer(new Response("", { status: 500 })));
    expect(screen.getByRole("dialog").textContent).toBe(before);
    expect(await submit("room file")).toEqual([]);
  });

  it("FailedUploadIsShown: an invoice that fails after leaving Funding shows nothing", async () => {
    await openSection("invoice");
    await startUpload("invoice", "a");
    await click("Next");
    const request = await take("/upload");
    await act(async () => request.lose());
    await click("Back");
    expect(screen.queryByText(/Failed to upload file/)).toBeNull();
  });
});
