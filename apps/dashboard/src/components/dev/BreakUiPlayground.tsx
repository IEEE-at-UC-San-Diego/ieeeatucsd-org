import { useEffect, useMemo, useState } from "react";
import { SponsorStatsCards } from "@/components/dashboard/manage-sponsors/SponsorStatsCards";
import { SponsorTable } from "@/components/dashboard/manage-sponsors/SponsorTable";
import type { SortConfig } from "@/components/dashboard/manage-users/types";
import { UserStatsCards } from "@/components/dashboard/manage-users/UserStatsCards";
import { UserTable } from "@/components/dashboard/manage-users/UserTable";
import { ActivityLedger } from "@/components/dashboard/overview/ActivityLedger";
import { StandingPanel } from "@/components/dashboard/overview/StandingPanel";
import {
	BREAK_UI_MODES,
	type BreakUiDatasetMode,
	getBreakUiFixtures,
	toBreakUiSponsorRows,
} from "@/lib/dev/breakUiFixtures";

const VALID_MODES = new Set<BreakUiDatasetMode>(
	BREAK_UI_MODES.map((m) => m.id),
);

function readModeFromUrl(): BreakUiDatasetMode {
	if (typeof window === "undefined") return "demo";
	const param = new URLSearchParams(window.location.search).get("data");
	if (param && VALID_MODES.has(param as BreakUiDatasetMode)) {
		return param as BreakUiDatasetMode;
	}
	return "demo";
}

function isPlaygroundActive(): boolean {
	if (typeof window === "undefined") return false;
	return new URLSearchParams(window.location.search).get("break-ui") === "1";
}

/**
 * Dev-only stress-test harness for `break-ui`.
 * Open any dashboard URL with `?break-ui=1` (and optionally `&data=worst|empty|one|huge`).
 * Tree-shaken out of production builds via `import.meta.env.DEV`.
 */
export function BreakUiPlayground() {
	const [active, setActive] = useState(isPlaygroundActive);
	const [mode, setMode] = useState<BreakUiDatasetMode>(readModeFromUrl);
	const [sortConfig, setSortConfig] = useState<SortConfig>({
		field: "name",
		direction: "asc",
	});
	const [sponsorSort, setSponsorSort] = useState<SortConfig>({
		field: "organizationName",
		direction: "asc",
	});

	useEffect(() => {
		const onPopState = () => {
			setActive(isPlaygroundActive());
			setMode(readModeFromUrl());
		};
		window.addEventListener("popstate", onPopState);
		return () => window.removeEventListener("popstate", onPopState);
	}, []);

	const selectMode = (next: BreakUiDatasetMode) => {
		setMode(next);
		if (typeof window !== "undefined") {
			const url = new URL(window.location.href);
			url.searchParams.set("break-ui", "1");
			url.searchParams.set("data", next);
			window.history.replaceState(null, "", url.toString());
		}
	};

	const fixtures = useMemo(() => getBreakUiFixtures(mode), [mode]);
	const sponsorRows = useMemo(
		() => toBreakUiSponsorRows(fixtures.sponsors),
		[fixtures.sponsors],
	);

	if (!import.meta.env.DEV || !active) return null;

	return (
		<div className="fixed inset-0 z-[90] overflow-y-auto overscroll-contain bg-background pb-24">
			<div className="mx-auto max-w-[1360px] space-y-8 px-4 py-6 sm:px-6">
				<header className="space-y-1 border-b pb-4">
					<h1 className="text-xl font-semibold tracking-tight">
						Break UI — Dashboard Stress Test
					</h1>
					<p className="text-sm text-muted-foreground">
						Dev-only harness rendering core dashboard surfaces with demo,
						worst-case, empty, single-item, and 1,000-row fixtures.
					</p>
				</header>

				<section className="space-y-4">
					<h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
						Overview Standing &amp; Recent Activity
					</h2>
					<StandingPanel {...fixtures.standing} />
					<ActivityLedger items={fixtures.activities} />
				</section>

				<section className="space-y-3">
					<h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
						Manage Users ({fixtures.users.length.toLocaleString("en-US")})
					</h2>
					<UserStatsCards stats={fixtures.userStats} />
					<UserTable
						users={fixtures.users.slice(0, mode === "huge" ? 100 : undefined)}
						sortConfig={sortConfig}
						onSort={(field) =>
							setSortConfig((prev) => ({
								field,
								direction:
									prev.field === field && prev.direction === "asc"
										? "desc"
										: "asc",
							}))
						}
						currentUserId={fixtures.users[0]?._id}
					/>
				</section>

				<section className="space-y-3">
					<h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
						Manage Sponsors
					</h2>
					<SponsorStatsCards
						stats={{
							totalSponsors: fixtures.sponsors.length,
							goldSponsors: fixtures.sponsors.filter(
								(s) => s.sponsorTier === "Gold",
							).length,
							silverSponsors: fixtures.sponsors.filter(
								(s) => s.sponsorTier === "Silver",
							).length,
							bronzeSponsors: fixtures.sponsors.filter(
								(s) => s.sponsorTier === "Bronze",
							).length,
						}}
					/>
					<SponsorTable
						sponsors={sponsorRows}
						sortConfig={sponsorSort}
						onSort={(field) =>
							setSponsorSort((prev) => ({
								field,
								direction:
									prev.field === field && prev.direction === "asc"
										? "desc"
										: "asc",
							}))
						}
					/>
				</section>
			</div>

			{/* Neutral dev-only segmented control at bottom-center */}
			<div
				role="tablist"
				aria-label="Break UI dataset mode"
				style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
				className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-neutral-300 bg-neutral-100 p-1 text-xs shadow-md dark:border-neutral-700 dark:bg-neutral-900"
			>
				{BREAK_UI_MODES.map((item) => {
					const selected = mode === item.id;
					return (
						<button
							key={item.id}
							type="button"
							role="tab"
							aria-selected={selected}
							onClick={() => selectMode(item.id)}
							className={
								selected
									? "rounded-full bg-white px-3 py-1 font-medium text-neutral-950 shadow-xs dark:bg-neutral-100 dark:text-neutral-950"
									: "rounded-full px-3 py-1 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
							}
						>
							{item.label}
						</button>
					);
				})}
			</div>
		</div>
	);
}
