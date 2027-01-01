export const title = "An event's status, from request to public listing";

const LABELS = {
  none: "No event yet",
  draft: "Draft",
  submitted: "Waiting for review",
  pending: "Waiting for review",
  needs_review: "Waiting for review",
  approved: "Approved, not public",
  completed: "Published on the website",
  declined: "Declined",
  deleted: "Deleted",
};

export const state = ({ row, last }) => {
  if (!row.published || row.status === "completed") return LABELS[row.status];
  return last.call === "updateStatus"
    ? "You are told it worked, but it is still public"
    : "Older event, approved or declined but still public";
};

const OUTCOMES = {
  Draft: "an admin moves it back to draft",
  "Waiting for review": "it is sent for review",
  "Approved, not public": "an admin approves it",
  "Published on the website": "it is published [approved first]",
  Declined: "an admin declines it",
};

export const step = (action, from, to) => {
  const [before, after] = [state(from), state(to)];
  if (action === "Rest") return null;
  if (action === "Create") {
    if (to.row.status === "completed") return null;
    return to.row.status === "draft" ? "you save a quick draft" : "you submit a request";
  }
  if (action === "Remove") return before === "Published on the website" ? "you delete it" : null;
  if (after === "You are told it worked, but it is still public") {
    return "an admin unpublishes it or sets the same status";
  }
  if (from.old && from.row.published && from.row.status !== "completed") {
    return before === "Older event, approved or declined but still public" &&
      after === "Published on the website"
      ? "an admin publishes it again"
      : null;
  }
  if (before === "Published on the website" && after === "Approved, not public") {
    return "an admin unpublishes it";
  }
  return OUTCOMES[after] ?? null;
};

export const group = (vars) => {
  const label = state(vars);
  if (label.includes("public") && label !== "Approved, not public") return "On the website";
  return label.startsWith("Published") ? "On the website" : "Not on the website";
};
export const colors = { "On the website": "teal", "Not on the website": "blue" };
