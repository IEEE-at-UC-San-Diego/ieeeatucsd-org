export const title = "The event request form, from opening it to Submit";

export const state = (v) => {
  if (!v.open) return v.phase === "succeeded" ? "Request submitted" : "Form closed";
  if (v.prompt) return "Discard This Event Request?";
  switch (v.phase) {
    case "succeeded":
      return "Request submitted";
    case "submitting":
      return v.changed ? "Submitting, your edits are stored" : "Submitting";
    case "failed":
      return v.changed
        ? "Submit failed, but your edits are on the event"
        : "Save or submit failed, event unchanged";
    default:
      if (v.step === 1 && v.opened === "new request") return "Requirements";
      return v.step === 6 ? "Review" : "Filling in the form";
  }
};

const LABELS = {
  NextStep: "you press Next [this step is complete]",
  Back: "you press Back",
  Save: "you press Save",
  Submit: "you press Submit",
  KeepEditing: "you keep editing",
  DiscardChanges: "you discard the changes",
  SaveWorks: "the save works",
  CreateWorks: "the request is created",
  DetailsWork: "your edits are stored",
  StatusWorks: "the status changes",
  CallFails: "the server refuses it",
};

const CANCEL_SHOWN = ["Requirements", "Filling in the form"];

export const step = (action, from, to) => {
  if (action === "Cancel") {
    if (!CANCEL_SHOWN.includes(state(from))) return null;
    return to.prompt ? "you press Cancel [with unsaved edits]" : "you press Cancel [no edits]";
  }
  if (action === "KeepEditing" && !CANCEL_SHOWN.includes(state(to))) return null;
  if (from.phase === "saving" && action === "CallFails") return "the save fails";
  return LABELS[action] ?? null;
};

export const group = ({ open, prompt, phase }) => {
  if (!open || phase === "succeeded") return "Finished";
  if (prompt || phase !== "submitting") return "Your turn";
  return "Waiting for the dashboard";
};
export const colors = {
  "Your turn": "blue",
  "Waiting for the dashboard": "yellow",
  Finished: "teal",
};
