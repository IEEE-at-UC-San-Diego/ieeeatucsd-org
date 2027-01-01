export type ReimbursementStatus =
  | "submitted"
  | "declined"
  | "approved"
  | "paid";

export function transitionReimbursementStatus(
  from: ReimbursementStatus,
  to: Exclude<ReimbursementStatus, "paid">,
  reason: string | undefined,
): ReimbursementStatus {
  if (from === "paid") {
    throw new Error("Cannot move a paid reimbursement backward");
  }
  if (to === "declined" && !reason?.trim()) {
    throw new Error("Decline reason is required");
  }
  if (from === "submitted" && (to === "approved" || to === "declined")) {
    return to;
  }
  if (from === to) return from;
  throw new Error(`Cannot move a reimbursement from ${from} to ${to}`);
}

export function transitionReimbursementPayment(
  from: ReimbursementStatus,
): "paid" {
  if (from !== "approved") {
    throw new Error("Payment details can only be recorded on an approved reimbursement");
  }
  return "paid";
}

export function assertReimbursementDeletable(status: ReimbursementStatus) {
  if (status === "paid") {
    throw new Error("Cannot delete a paid reimbursement");
  }
}

export const PAYMENT_STARTED = "payment_started";
export const PAYMENT_TAKEN_OVER = "payment_taken_over";

export type PaymentOfficer = { officerId: string; since: number };

const PAYMENT_OFFICER_ACTIONS: Record<ReimbursementStatus, string[]> = {
  submitted: [],
  declined: [],
  approved: [PAYMENT_STARTED, PAYMENT_TAKEN_OVER],
  paid: ["payment_details_added", "status_changed_to_paid"],
};

export function findPaymentOfficer(reimbursement: {
  status: ReimbursementStatus;
  auditLogs?: { action: string; createdBy: string; timestamp: number }[];
}): PaymentOfficer | undefined {
  const actions = PAYMENT_OFFICER_ACTIONS[reimbursement.status];
  const entry = reimbursement.auditLogs
    ?.filter((log) => actions.includes(log.action))
    .at(-1);
  return entry && { officerId: entry.createdBy, since: entry.timestamp };
}
