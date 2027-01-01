export const title = "A quick draft, from opening the form to the saved draft";

const LOST = {
  "failed save": "The save failed and your draft is gone",
  "another save": "Your second draft closed and is gone",
  convert: "Your edits are gone without a question",
};

export const state = (v) => {
  if (v.lost.length > 0) return LOST[v.lost[0]];
  const saving = v.saves.length > 0;
  switch (v.surface) {
    case "wizard":
      return "Event request form";
    case "view":
    case "none":
      return saving ? "Event list, draft still saving" : "Event list";
    default:
      if (v.prompt) return "Discard Unsaved Changes?";
      if (saving) return v.typed ? "Typing a second draft, first still saving" : "Second draft form, first still saving";
      return v.typed ? "Draft form with your edits" : "Draft form, nothing typed";
  }
};

const LABELS = {
  OpenDraftForm: "you open a draft form",
  Type: "you type",
  SaveDraft: "you press Create Draft or Save Draft",
  Cancel: "you press Cancel",
  KeepEditing: "you keep editing",
  DiscardChanges: "you discard the changes",
  Convert: "you press Convert to Event Request",
  SubmitWizard: "you submit the request",
  ViewEvent: "you open an event",
  CloseView: "you close the event",
  DraftSaveFails: "the save fails",
};

const SAME_KIND = "the first draft is saved [both new, or both edits]";
const OTHER_KIND = "the first draft is saved [one new, one edit]";

export const step = (action, from, to) => {
  const formOpen = from.surface !== "none" && from.surface !== "view";
  if (action === "DraftSaved") {
    if (!formOpen) return "the draft is saved";
    return to.surface === "none" ? SAME_KIND : OTHER_KIND;
  }
  if (action === "CancelWizard") {
    if (!from.typed && from.saves.length > 0) return null;
    return from.typed ? "you press Cancel [after editing the draft]" : "you press Cancel [draft not edited]";
  }
  if (formOpen && from.saves.length > 0 && action !== "Type") return null;
  return LABELS[action] ?? null;
};

export const group = ({ lost, surface }) => {
  if (lost.length > 0) return "Work lost";
  return surface === "none" || surface === "view" ? "Event list" : "Form open";
};
export const colors = { "Work lost": "pink", "Event list": "teal", "Form open": "blue" };
