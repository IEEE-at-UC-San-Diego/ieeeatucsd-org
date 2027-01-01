/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from "vitest";
import {
  chooseFor,
  click,
  field,
  openManageEvents,
  openScreen,
  prompt,
  type,
} from "../../../tools/tla-check/manageEventsPage";

const NEW = "Create Quick Draft";
const EDIT = "Edit Draft Event";
const WIZARD = "Convert Draft to Event Request";

async function typeNewDraft(name: string) {
  await click("Quick Draft");
  await type(/^Event Name/, name);
}

describe("the real page takes the model's steps", () => {
  it.each([NEW, EDIT])("%s asks before it drops typed work", async (form) => {
    openManageEvents([{ eventName: "Stored" }]);
    if (form === NEW) await click("Quick Draft");
    else await chooseFor("Stored", "Edit");
    expect(openScreen()).toBe(form);
    await click("Cancel");
    expect([openScreen(), prompt()]).toEqual([null, null]);

    if (form === NEW) await click("Quick Draft");
    else await chooseFor("Stored", "Edit");
    await type(/^Event Name/, "Typed");
    await click("Cancel");
    expect(prompt()).toBe("Discard Unsaved Changes?");
    await click("Keep Editing");
    expect(field(/^Event Name/).value).toBe("Typed");
    await click("Cancel");
    await click("Discard Changes");
    expect([openScreen(), prompt()]).toEqual([null, null]);
  });

  it("closes the form at Save and stores the draft when Convex answers", async () => {
    const convex = openManageEvents();
    await typeNewDraft("Social");
    await click("Create Draft");
    expect(openScreen()).toBe(null);
    await convex.next("create").succeed();
    expect(convex.event("Social")?.status).toBe("draft");
  });

  it("lets a finished save close only a form of its own kind", async () => {
    const convex = openManageEvents([{ eventName: "Stored" }]);
    await typeNewDraft("Social");
    await click("Create Draft");
    await chooseFor("Stored", "Edit");
    await convex.next("create").succeed();
    expect(openScreen()).toBe(EDIT);
  });

  it("closes the event that was deleted and no other", async () => {
    const convex = openManageEvents([
      { eventName: "First", status: "submitted" },
      { eventName: "Second", status: "submitted" },
    ]);
    await click("View First");
    await click("Delete Event");
    await click("Delete Event");
    await click("Close");
    await click("View Second");
    await convex.next("remove").succeed();
    expect(openScreen()).toBe("Second");

    await click("Delete Event");
    await click("Delete Event");
    await convex.next("remove").succeed();
    expect(openScreen()).toBe(null);
  });
});

describe("known findings on the real code", () => {
  it("FailedSaveKeepsTypedWork: the form is gone and opens empty", async () => {
    const convex = openManageEvents();
    await typeNewDraft("Social");
    await click("Create Draft");
    await convex.next("create").fail();
    expect(openScreen()).toBe(null);
    expect(convex.event("Social")).toBeUndefined();
    await click("Quick Draft");
    expect(field(/^Event Name/).value).toBe("");
  });

  it("LateSaveLeavesOtherFormsOpen: saving one draft closes the next", async () => {
    const convex = openManageEvents();
    await typeNewDraft("Social");
    await click("Create Draft");
    await typeNewDraft("Workshop");
    await convex.next("create").succeed();
    expect([openScreen(), prompt()]).toEqual([null, null]);
    await click("Quick Draft");
    expect(field(/^Event Name/).value).toBe("");
  });

  it("ConvertedEditsAreNotDroppedSilently: Cancel drops converted edits", async () => {
    const convex = openManageEvents([{ eventName: "Stored" }]);
    await chooseFor("Stored", "Edit");
    await type(/^Event Name/, "Renamed");
    await click("Convert to Event Request");
    expect(openScreen()).toBe(WIZARD);
    expect(field(/^Event Name/).value).toBe("Renamed");
    await click("Cancel");
    expect([openScreen(), prompt()]).toEqual([null, null]);
    expect(convex.calls).toEqual([]);
    expect(convex.event("Renamed")).toBeUndefined();
  });
});
