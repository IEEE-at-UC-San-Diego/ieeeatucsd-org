import { type Choice, choice, expect, host, test } from "@anomaly/tear/mbt";
import {
	type PaidModalState,
	type PaymentReviewForm,
	paidModalReducer,
	toPaymentDetails,
} from "./paidModal";

const NOW = Date.UTC(2026, 10, 8);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

type Act = { op: "date"; value: string } | { op: "confirm" };

type Snap = {
	paymentDate: string;
	paidAt: number | null;
};

type App = {
	state: PaidModalState;
	paidAt: number | null;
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

function pacificDay(timestamp: number): string {
	return new Intl.DateTimeFormat("en-US", {
		timeZone: "America/Los_Angeles",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(timestamp);
}

function calendarDay(isoDate: string): string {
	const [year, month, day] = isoDate.split("-");
	return `${month}/${day}/${year}`;
}

const pay = host<App, Act, null, Snap>({
	open: () => ({ state: reviewing(), paidAt: null }),
	act: (app, action) => {
		if (action.op === "date") {
			app.state = paidModalReducer(app.state, {
				type: "fieldChanged",
				field: "paymentDate",
				value: action.value,
			});
			app.paidAt = null;
			return null;
		}
		const form = formOf(app.state);
		if (!form) return null;
		app.paidAt = toPaymentDetails(form, {
			proofUrl: "https://proof.example/p",
			fallbackAmount: 99,
			now: NOW,
		}).paymentDate;
		return null;
	},
	observe: (app) => ({
		paymentDate: formOf(app.state)?.paymentDate ?? "",
		paidAt: app.paidAt,
	}),
});

export default test<Act, undefined, { pay: typeof pay }>({
	id: "paid-date",
	maxSteps: 6,
	hosts: { pay },
	choices(): Choice<Act>[] {
		return [
			choice({ op: "date", value: "2026-11-01" }, 2),
			choice({ op: "date", value: "2026-01-15" }),
			choice({ op: "date", value: "2026-03-08" }),
			choice({ op: "date", value: "" }),
			choice({ op: "confirm" }, 3),
		];
	},
	act(w, action) {
		w.hosts.pay.send(action);
	},
	check(w) {
		const snap = w.snapshots.pay;
		if (snap.paidAt === null || !ISO_DATE.test(snap.paymentDate)) return;
		expect(pacificDay(snap.paidAt), "payment-day").toEqual(
			calendarDay(snap.paymentDate),
		);
	},
});
