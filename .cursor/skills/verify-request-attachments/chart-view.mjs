export const title = "An invoice upload in the event request form";

const WRONG_REQUEST = "Next request open, old invoice uploading";

export const state = (v) => {
  const open = v.screen !== "closed";
  if (v.missing.length > 0) return "Submitted without the invoice you uploaded";
  if (v.silent.length > 0) return "The upload failed and nothing tells you";
  const has = (list, item) => list.some((o) => o.id === item.id && o.request === item.request);
  if (open && v.list.some((item) => item.request !== v.request)) {
    return "The invoice is on the wrong request";
  }
  if (open && v.expected.some((item) => !has(v.list, item))) return "An invoice is gone";
  if (open && v.list.some((item) => !has(v.expected, item))) return "A removed invoice is back";

  const upload = v.uploads[1];
  const busy = upload.phase === "uploading" || upload.phase === "scanning";
  const suffix = busy ? ", invoice uploading" : "";
  if (!open) return `Form closed${suffix}`;
  if (busy && upload.request !== v.request) return WRONG_REQUEST;
  if (v.removal.open) return `Remove Invoice?${suffix && ", another one uploading"}`;
  return `${v.screen === "section" ? "Funding step" : "Another step"}${suffix}`;
};

const LABELS = {
  OpenSection: "you go to Funding",
  LeaveSection: "you leave Funding",
  StartUpload: "you upload an invoice",
  ClickRemove: "you press Remove on an invoice",
  ConfirmRemove: "you confirm",
  KeepItem: "you press Cancel",
  Submit: "you submit",
  Discard: "you close the form",
  OpenNextRequest: "you open another request",
  TypeInvoice: "you add an invoice by hand",
  InvoiceStored: "the scan starts",
  FinishUpload: "the upload finishes",
  UploadFails: "the upload fails",
};
export const step = (action, from, to) => {
  const [before, after] = [state(from), state(to)];
  if (before === WRONG_REQUEST && after !== "The invoice is on the wrong request") return null;
  if (action === "Discard" && before !== "Funding step, invoice uploading") return null;
  if (after === "Form closed" && before.startsWith("Form closed")) return null;
  return LABELS[action] ?? null;
};

export const group = (v) => (v.screen === "closed" ? "Form closed" : "Form open");
export const colors = { "Form open": "blue", "Form closed": "teal" };
