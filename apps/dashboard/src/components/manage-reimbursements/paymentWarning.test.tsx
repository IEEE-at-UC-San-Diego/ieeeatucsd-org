// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/dashboard/ConfirmDialog";
import { Route } from "@/routes/_dashboard/manage-reimbursements";

const { page } = vi.hoisted(() => ({
	page: { reimbursements: [] as unknown[] },
}));

vi.mock("@/hooks/usePermissions", () => ({
	usePermissions: () => ({
		hasAdminAccess: true,
		isLoading: false,
		logtoId: "tia",
		user: { name: "Tia Treasurer" },
		getAuthHeaders: async () => ({}),
	}),
}));

vi.mock("@/hooks/useAuthedConvex", () => ({
	useAuthedQuery: () => page.reimbursements,
	useAuthedMutation: () => vi.fn(),
}));

vi.mock("@/hooks/useUnsavedChangesGuard", () => ({
	useUnsavedChangesGuard: () => async () => true,
}));

vi.stubGlobal("matchMedia", () => ({
	matches: false,
	addEventListener: vi.fn(),
	removeEventListener: vi.fn(),
}));

async function openRequest(paymentOfficer?: {
	officerId: string;
	officerName: string;
	since: number;
}) {
	page.reimbursements = [
		{
			_id: "req_1",
			_creationTime: 1,
			title: "Officer snacks",
			department: "internal",
			status: "approved",
			submittedBy: "mia",
			submittedByName: "Mia Member",
			totalAmount: 42,
			paymentOfficer,
		},
	];
	Object.assign(Route, {
		useSearch: () => ({
			q: "",
			status: ["approved"],
			sort: "_creationTime",
			dir: "desc",
			page: 1,
			id: "req_1",
		}),
		useNavigate: () => vi.fn(),
	});
	const Page = Route.options.component;
	if (!Page) throw new Error("missing manage page");
	await Page.preload?.();
	render(
		<ConfirmProvider>
			<Suspense>
				<Page />
			</Suspense>
		</ConfirmProvider>,
	);
}

const button = (name: string) => screen.queryByRole("button", { name });

afterEach(cleanup);

it("warns an officer that someone else is paying, and offers only a takeover", async () => {
	await openRequest({
		officerId: "eve",
		officerName: "Eve Executive",
		since: Date.parse("2026-11-05T12:00:00"),
	});

	await screen.findByText("Request Details");
	expect(button("Start Payment")).toBeNull();
	expect(button("Mark as Paid")).toBeNull();
	expect(button("Take Over Payment")).toBeTruthy();
	expect(screen.getByRole("status").textContent).toMatch(
		/Eve Executive is paying this request.*Nov 5, 2026, 12:00/,
	);
});

it("lets an officer start a payment nobody has started", async () => {
	await openRequest();

	expect(
		await screen.findByRole("button", { name: "Start Payment" }),
	).toBeTruthy();
	expect(screen.queryByText(/is paying this request/)).toBeNull();
});
