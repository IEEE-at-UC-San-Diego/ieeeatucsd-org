import { type Choice, choice, expect, host, test } from "@anomaly/tear/mbt";
import {
	type PaidModalState,
	type PaymentReviewForm,
	paidModalReducer,
	toPaymentDetails,
} from "./paidModal";

const FALLBACK_AMOUNT = 99;
const NOW = Date.UTC(2026, 10, 8);

type Act = { op: "amount"; value: string } | { op: "confirm" };

type Snap = {
	amount: string;
	amountPaid: number | null;
};

type App = {
	state: PaidModalState;
	amountPaid: number | null;
};

function reviewing(): PaidModalState {
	return {
		status: "reviewing",
		reimbursementId: "r1",
		proofUrl: "https://proof.example/p",
		form: {
			confirmationNumber: "ZEL-1",
			paymentDate: "2026-11-01",
			amount: "42.50",
			memo: "",
		},
	};
}

function formOf(state: PaidModalState): PaymentReviewForm | null {
	if (state.status === "reviewing" || state.status === "submitting") {
		return state.form;
	}
	return null;
}

function amountOnRecord(typed: string): number {
	const trimmed = typed.trim();
	if (trimmed === "") return FALLBACK_AMOUNT;
	const parsed = Number(trimmed);
	if (!Number.isFinite(parsed)) return FALLBACK_AMOUNT;
	return parsed;
}

const pay = host<App, Act, null, Snap>({
	open: () => ({ state: reviewing(), amountPaid: null }),
	act: (app, action) => {
		if (action.op === "amount") {
			app.state = paidModalReducer(app.state, {
				type: "fieldChanged",
				field: "amount",
				value: action.value,
			});
			app.amountPaid = null;
			return null;
		}
		const form = formOf(app.state);
		if (!form) return null;
		app.amountPaid = toPaymentDetails(form, {
			proofUrl: "https://proof.example/p",
			fallbackAmount: FALLBACK_AMOUNT,
			now: NOW,
		}).amountPaid;
		return null;
	},
	observe: (app) => ({
		amount: formOf(app.state)?.amount ?? "",
		amountPaid: app.amountPaid,
	}),
});

export default test<Act, undefined, { pay: typeof pay }>({
	id: "paid-amount",
	maxSteps: 8,
	hosts: { pay },
	choices(): Choice<Act>[] {
		return [
			choice({ op: "amount", value: "0" }, 3),
			choice({ op: "amount", value: "0.00" }, 2),
			choice({ op: "amount", value: "42.50" }),
			choice({ op: "amount", value: "" }, 2),
			choice({ op: "confirm" }, 3),
		];
	},
	act(w, action) {
		w.hosts.pay.send(action);
	},
	check(w) {
		const snap = w.snapshots.pay;
		if (snap.amountPaid === null) return;
		expect(snap.amountPaid, "amount-paid").toEqual(amountOnRecord(snap.amount));
	},
});
