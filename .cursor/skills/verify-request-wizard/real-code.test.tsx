/**
 * @vitest-environment jsdom
 */
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  canGoBack,
  canGoNext,
  canStartSave,
  canStartSubmit,
  type WizardPhase,
  type WizardState,
  wizardReducer,
} from "@/hooks/wizardState";
import {
  chooseFor,
  click,
  field,
  openManageEvents,
  openScreen,
  prompt,
  select,
  type,
} from "../../../tools/tla-check/manageEventsPage";

const DISCARD = "Discard This Event Request?";
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const step = () => screen.getByText(/^Step \d of 6/).textContent;

async function next(times: number) {
  for (let i = 0; i < times; i++) await click("Next");
}

async function fillBasics() {
  await type(/^Event Name/, "Social");
  await type(/^Event Description/, "Snacks");
  await select(/^Event Type/, "Social");
}

async function openStored(status: "draft" | "submitted", name = "Stored") {
  if (status === "submitted") return chooseFor(name, "Edit");
  await chooseFor(name, "Edit");
  await click("Convert to Event Request");
}

describe("the real wizard takes the model's steps", () => {
  it("allows each action in the phases the model allows it", () => {
    const phases: WizardPhase["kind"][] = [
      "editing",
      "saving",
      "submitting",
      "succeeded",
      "failed",
    ];
    for (const kind of phases) {
      for (let at = 1; at <= 6; at++) {
        const phase = (kind === "failed" ? { kind, message: "" } : { kind }) as WizardPhase;
        const state: WizardState = { step: at, stepCount: 6, phase };
        const editable = kind === "editing" || kind === "failed";
        expect(canGoNext(state)).toBe(editable && at < 6);
        expect(canGoBack(state)).toBe(editable && at > 1);
        expect(canStartSave(state)).toBe(editable);
        expect(canStartSubmit(state)).toBe(editable && at === 6);
        const after = (action: Parameters<typeof wizardReducer>[1]) =>
          wizardReducer(state, action).phase.kind;
        expect(after({ type: "saveStarted" })).toBe(editable ? "saving" : kind);
        expect(after({ type: "submitStarted" })).toBe(
          editable && at === 6 ? "submitting" : kind,
        );
        expect(after({ type: "saveSucceeded" })).toBe(kind === "saving" ? "editing" : kind);
        expect(after({ type: "submitSucceeded" })).toBe(
          kind === "submitting" ? "succeeded" : kind,
        );
      }
    }
  });

  it("stops at the requirements, basics and logistics checks, then creates one request", async () => {
    const convex = openManageEvents();
    await click("New Event Request");
    expect(button("Next").disabled).toBe(true);
    await click(/I have read the requirements/, "checkbox");
    await click("Next");
    expect(button("Next").disabled).toBe(true);
    await fillBasics();
    await click("Next");
    for (const required of [/^Location/, /^Event Code/]) {
      await type(required, "");
      expect(button("Next").disabled).toBe(true);
      await type(required, "EBU1");
    }
    await next(3);
    expect(step()).toBe("Step 6 of 6: Review");
    await click("Submit Request");
    await click("Submitting…");
    await click("Cancel");
    expect([convex.calls.length, prompt()]).toEqual([1, null]);
    await convex.next("create").succeed();
    expect(convex.event("Social")?.status).toBe("submitted");
  });

  it("keeps the form and allows another try when creating fails", async () => {
    const convex = openManageEvents();
    await click("New Event Request");
    await click(/I have read the requirements/, "checkbox");
    await click("Next");
    await fillBasics();
    await click("Next");
    await type(/^Location/, "EBU1");
    await type(/^Event Code/, "SOCIAL");
    await next(3);
    await click("Submit Request");
    await convex.next("create").fail();
    expect(screen.getByRole("alert").textContent).toBe("Auth token expired");
    await click("Submit Request");
    await convex.next("create").succeed();
    expect(convex.tables.table("events")).toHaveLength(1);
  });

  it("asks before it drops edits, also those made while a save runs", async () => {
    const convex = openManageEvents([{ eventName: "Stored", status: "submitted" }]);
    await openStored("submitted");
    await type(/^Event Name/, "Saved");
    await click("Cancel");
    expect(prompt()).toBe(DISCARD);
    await click("Keep Editing");
    await click("Save");
    await type(/^Event Name/, "Typed during the save");
    await convex.next("update").succeed();
    expect(convex.event("Saved")?.status).toBe("submitted");
    await click("Cancel");
    expect(prompt()).toBe(DISCARD);
    await click("Discard Changes");
    expect([openScreen(), prompt()]).toEqual([null, null]);

    await openStored("submitted", "Saved");
    await click("Cancel");
    expect([openScreen(), prompt()]).toEqual([null, null]);
  });

  it("submits a draft as details first, then the status", async () => {
    const convex = openManageEvents([{ eventName: "Stored" }]);
    await openStored("draft");
    await next(4);
    await click("Submit Request");
    await convex.next("update").succeed();
    expect(convex.event("Stored")?.status).toBe("draft");
    await convex.next("updateStatus").succeed();
    expect(convex.event("Stored")?.status).toBe("submitted");
  });
});

describe("known findings on the real code", () => {
  it("FailedSubmitChangesNothing: the details are stored when the status call fails", async () => {
    const convex = openManageEvents([{ eventName: "Stored" }]);
    await openStored("draft");
    await type(/^Event Name/, "Renamed");
    await next(4);
    await click("Submit Request");
    await convex.next("update").succeed();
    await convex.next("updateStatus").fail();
    expect(screen.getByRole("alert").textContent).toBe("Auth token expired");
    expect(convex.event("Renamed")?.status).toBe("draft");
  });

  it("FailedSubmitChangesNothing: it rewrites an event published in the meantime", async () => {
    const convex = openManageEvents([{ eventName: "Stored" }]);
    await openStored("draft");
    await type(/^Event Name/, "Renamed");
    await next(4);
    Object.assign(convex.event("Stored") ?? {}, {
      status: "completed",
      published: true,
      isDraft: false,
    });
    await click("Submit Request");
    await convex.next("update").succeed();
    await convex.next("updateStatus").succeed();
    expect(screen.getByRole("alert").textContent).toBeTruthy();
    expect(convex.event("Renamed")).toMatchObject({ status: "completed", published: true });
  });
});
