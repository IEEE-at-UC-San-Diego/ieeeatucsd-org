export const title = "An invoice upload in the event request form";

export const state = (v) => {
  if (v.screen === "closed") return "Form closed";
  const upload = v.uploads[1];
  const mine = upload.request === v.request;
  const busy = mine && (upload.phase === "uploading" || upload.phase === "scanning");
  if (v.removal.open) return busy ? "Remove Invoice?, another one uploading" : "Remove Invoice?";
  const step = v.screen === "section" ? "Funding step" : "Another step";
  if (busy) return v.screen === "section" ? `${step}, invoice uploading` : `${step}, invoice uploading, Submit waits`;
  if (mine && upload.phase === "failed") return `${step}, upload failed message`;
  return step;
};

const LABELS = {
  OpenSection: "you go to Funding",
  LeaveSection: "you leave Funding",
  StartUpload: "you upload an invoice",
  ClickRemove: "you press Remove on an invoice",
  ConfirmRemove: "you confirm",
  KeepItem: "you press Cancel",
  Submit: "you submit",
  Discard: "you discard the changes",
  OpenNextRequest: "you open another request",
  FinishUpload: "the upload finishes",
  UploadFails: "the upload fails",
};
// Discard is drawn only where it drops a running upload.
export const step = (action, from, to) =>
  state(from) === state(to) || (action === "Discard" && !state(from).includes("uploading"))
    ? null
    : (LABELS[action] ?? null);

export const group = (v) => (v.screen === "closed" ? "Form closed" : "Form open");
export const colors = { "Form open": "blue", "Form closed": "teal" };
