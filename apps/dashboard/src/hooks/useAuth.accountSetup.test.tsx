/**
 * @vitest-environment jsdom
 */
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/dashboard/ConfirmDialog";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { AuthProvider } from "@/hooks/useAuth";
import { Route as SignInRoute } from "@/routes/signin";

type Account = { role: string; signedUp: boolean } | null;

const { server, logto, createAccount } = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	let account: unknown = null;
	return {
		server: {
			getAccount: () => account,
			setAccount: (next: unknown) => {
				account = next;
				for (const listener of listeners) listener();
			},
			subscribe: (listener: () => void) => {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
		},
		logto: {
			isAuthenticated: true,
			isLoading: false,
			signIn: vi.fn(async () => {}),
			signOut: vi.fn(async () => {}),
			clearAllTokens: vi.fn(async () => {}),
			getIdTokenClaims: async () => ({ sub: "new-person", name: "New" }),
			getAccessToken: async () => "access-token",
			getIdToken: async () => "id-token",
		},
		createAccount: vi.fn<() => Promise<unknown>>(),
	};
});

vi.mock("@logto/react", () => ({ useLogto: () => logto }));

vi.mock("convex/react", () => ({
	useAction: () => createAccount,
	useMutation: () => async () => null,
	useQueries: () => ({}),
	useQuery: (query: never, args: unknown) => {
		const account = useSyncExternalStore(server.subscribe, server.getAccount);
		if (args === "skip") return undefined;
		return getFunctionName(query) === "users:getMe" ? account : undefined;
	},
}));

const newMember: Account = { role: "Member", signedUp: false };
const MESSAGE = "We Couldn’t Set Up Your Account";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function serviceDown() {
	await pause(10);
	throw new Error("Failed to fetch Logto JWKS");
}

// A redirect loop never settles, so the page is removed after this many visits.
const VISIT_LIMIT = 20;

function openDashboard(path: string) {
	const visits: string[] = [];
	const root = createRootRoute({
		component: () => (
			<AuthProvider>
				<ConfirmProvider>
					<Outlet />
				</ConfirmProvider>
			</AuthProvider>
		),
	});
	const dashboard = createRoute({
		getParentRoute: () => root,
		id: "_dashboard",
		component: DashboardLayout,
	});
	const page = (pagePath: string, label: string) =>
		createRoute({
			getParentRoute: () => dashboard,
			path: pagePath,
			component: () => <p>{label}</p>,
		});
	const router = createRouter({
		routeTree: root.addChildren([
			createRoute({
				getParentRoute: () => root,
				path: "/signin",
				component: SignInRoute.options.component,
			}),
			dashboard.addChildren([
				page("/overview", "Overview page"),
				page("/events", "Events page"),
				page("/get-started", "First-time setup page"),
			]),
		]),
		history: createMemoryHistory({ initialEntries: [path] }),
	});
	router.subscribe("onBeforeNavigate", ({ toLocation }) => {
		visits.push(toLocation.pathname);
		if (visits.length === VISIT_LIMIT) cleanup();
	});
	render(<RouterProvider router={router as never} />);
	return visits;
}

beforeEach(() => {
	server.setAccount(null);
	vi.stubGlobal("matchMedia", () => ({
		matches: false,
		addEventListener: () => {},
		removeEventListener: () => {},
	}));
	vi.stubGlobal("scrollTo", () => {});
	vi.stubGlobal("fetch", async () =>
		Response.json({
			sessionToken: "bridge-token",
			expiresAt: Date.now() + 3_600_000,
		}),
	);
	vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	createAccount.mockReset();
	logto.signOut.mockClear();
});

it.each([
	{ from: "/signin", expected: ["/signin"] },
	{ from: "/overview", expected: ["/overview", "/signin"] },
])(
	"stops on one message when the account can't be created from $from",
	async ({ from, expected }) => {
		createAccount.mockImplementation(serviceDown);
		const visits = openDashboard(from);

		await waitFor(() => expect(createAccount).toHaveBeenCalledTimes(1));
		await pause(300);

		expect(visits).toEqual(expected);
		expect(screen.getByRole("heading", { name: MESSAGE })).toBeTruthy();
	},
);

it("keeps the message when a retry fails and opens first-time setup when one works", async () => {
	createAccount.mockImplementation(serviceDown);
	openDashboard("/signin");

	fireEvent.click(await screen.findByRole("button", { name: "Try Again" }));
	await waitFor(() => expect(createAccount).toHaveBeenCalledTimes(2));
	const tryAgain = await screen.findByRole("button", { name: "Try Again" });

	createAccount.mockImplementation(async () => {
		server.setAccount(newMember);
		return newMember;
	});
	fireEvent.click(tryAgain);

	expect(await screen.findByText("First-time setup page")).toBeTruthy();
	expect(createAccount).toHaveBeenCalledTimes(3);
});

it("signs out from the message", async () => {
	createAccount.mockImplementation(serviceDown);
	openDashboard("/signin");

	fireEvent.click(await screen.findByRole("button", { name: "Sign Out" }));

	expect(logto.signOut).toHaveBeenCalledWith(
		`${window.location.origin}/signin`,
	);
});

it("waits for a created account to arrive without showing the message", async () => {
	createAccount.mockImplementation(async () => {
		await pause(10);
		return newMember;
	});
	const visits = openDashboard("/signin");

	await waitFor(() => expect(createAccount).toHaveBeenCalledTimes(1));
	await pause(200);
	expect(screen.queryByRole("heading", { name: MESSAGE })).toBeNull();
	expect(visits).toEqual(["/signin"]);

	server.setAccount(newMember);
	expect(await screen.findByText("First-time setup page")).toBeTruthy();
});

it("shows the message when creating the account never finishes", async () => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	createAccount.mockReturnValue(new Promise(() => {}));
	openDashboard("/signin");

	await waitFor(() => expect(createAccount).toHaveBeenCalledTimes(1));
	expect(screen.queryByRole("heading", { name: MESSAGE })).toBeNull();
	await vi.advanceTimersByTimeAsync(12_000);

	expect(await screen.findByRole("heading", { name: MESSAGE })).toBeTruthy();
});

it("opens the page in the link for a member who is signed in", async () => {
	server.setAccount({ role: "Member", signedUp: true });
	const visits = openDashboard("/events");

	expect(await screen.findByText("Events page")).toBeTruthy();
	expect(visits).toEqual(["/events"]);
	expect(createAccount).not.toHaveBeenCalled();
});
