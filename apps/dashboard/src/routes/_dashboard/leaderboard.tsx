import { api } from "@convex/_generated/api";
import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import {
	DashboardPage,
	PageHeader,
} from "@/components/dashboard/DashboardPage";
import { SummaryStrip } from "@/components/dashboard/SummaryStrip";
import { UserAvatarFallback } from "@/components/dashboard/UserAvatarFallback";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useAuthedQuery } from "@/hooks/useAuthedConvex";
import { formatNumber, pluralize } from "@/lib/formatters";
import { prefetchAuthedQuery } from "@/lib/prefetch/prefetch";
import { cn } from "@/lib/utils";

const searchSchema = z.object({
	q: z.string().default("").catch(""),
	page: z.number().int().min(1).default(1).catch(1),
});

type LeaderboardSearch = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/_dashboard/leaderboard")({
	validateSearch: searchSchema,
	loader: (ctx) =>
		prefetchAuthedQuery(api.users.getLeaderboard, undefined, ctx),
	component: LeaderboardPage,
});

const ITEMS_PER_PAGE = 10;

function ordinal(n: number) {
	const mod100 = n % 100;
	if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
	switch (n % 10) {
		case 1:
			return `${n}st`;
		case 2:
			return `${n}nd`;
		case 3:
			return `${n}rd`;
		default:
			return `${n}th`;
	}
}

function LeaderboardPage() {
	const { user, logtoId } = useAuth();
	const leaderboard = useAuthedQuery(
		api.users.getLeaderboard,
		logtoId ? { logtoId } : "skip",
	);
	const { q, page: currentPage } = Route.useSearch();
	const navigate = Route.useNavigate();
	const setSearchParams = (patch: Partial<LeaderboardSearch>) =>
		navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
	const [searchTerm, setSearchInput] = useState(q);
	const setSearchTerm = (value: string) => {
		setSearchInput(value);
		setSearchParams({ q: value, page: 1 });
	};
	const setCurrentPage = (nextPage: number) =>
		setSearchParams({ page: nextPage });
	const loading = leaderboard === undefined;

	const filteredData = leaderboard?.filter((userData) => {
		const searchLower = searchTerm.toLowerCase();
		return (
			userData.name.toLowerCase().includes(searchLower) ||
			(userData.major && userData.major.toLowerCase().includes(searchLower))
		);
	});

	const totalItems = filteredData?.length || 0;
	const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE);
	const effectivePage = Math.min(currentPage, Math.max(1, totalPages));
	const startIndex = (effectivePage - 1) * ITEMS_PER_PAGE;
	const endIndex = startIndex + ITEMS_PER_PAGE;
	const paginatedData = filteredData?.slice(startIndex, endIndex);

	const currentUserRank = user?._id
		? (leaderboard?.findIndex((u) => u._id === user._id) ?? -1)
		: -1;
	const currentUserPoints =
		currentUserRank >= 0 ? leaderboard?.[currentUserRank]?.points : undefined;

	const totalPoints = leaderboard?.reduce((sum, u) => sum + u.points, 0) ?? 0;
	const memberCount = leaderboard?.length ?? 0;
	const avgPoints = memberCount > 0 ? Math.round(totalPoints / memberCount) : 0;

	const description =
		currentUserRank >= 0 && currentUserPoints !== undefined
			? `You’re ${ordinal(currentUserRank + 1)} of ${formatNumber(memberCount)} with ${formatNumber(currentUserPoints)} ${pluralize(currentUserPoints, "point")}.`
			: "Community rankings based on event participation and engagement.";

	const headCell = "px-4 py-2.5 text-xs font-medium text-muted-foreground";

	return (
		<DashboardPage variant="list">
			<PageHeader
				hideTitleOnMobile
				title="Leaderboard"
				description={description}
				actions={
					<div className="relative w-full md:w-[280px]">
						<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
						<Input
							type="search"
							name="q"
							autoComplete="off"
							enterKeyHint="search"
							placeholder="Search members or majors…"
							aria-label="Search members or majors"
							value={searchTerm}
							onChange={(e) => setSearchTerm(e.target.value)}
							className="pl-9"
						/>
					</div>
				}
			/>

			<SummaryStrip
				loading={loading}
				items={[
					{
						label: pluralize(memberCount, "member"),
						value: formatNumber(memberCount),
					},
					{ label: "points earned", value: formatNumber(totalPoints) },
					{ label: "average per member", value: formatNumber(avgPoints) },
				]}
			/>

			<section className="overflow-hidden rounded-md border">
				{loading ? (
					<div className="overflow-x-auto">
						<div className="flex items-center border-b px-4 py-2.5 text-xs font-medium text-muted-foreground">
							<span className="w-16">Rank</span>
							<span className="flex-1">Member</span>
							<span className="w-28 text-right">Points</span>
						</div>
						<div className="divide-y">
							{[...Array(ITEMS_PER_PAGE)].map((_, i) => (
								<div key={i} className="flex items-center gap-4 px-4 py-3">
									<Skeleton className="h-4 w-6 rounded-[4px]" />
									<Skeleton className="size-8 shrink-0 rounded-full" />
									<div className="min-w-0 flex-1 space-y-1.5">
										<Skeleton className="h-4 w-40 max-w-full rounded-[4px]" />
										<Skeleton className="h-3 w-24 rounded-[4px]" />
									</div>
									<Skeleton className="ml-auto h-4 w-16 shrink-0 rounded-[4px]" />
								</div>
							))}
						</div>
					</div>
				) : paginatedData && paginatedData.length > 0 ? (
					<div className="overflow-x-auto">
						<table className="w-full">
							<thead>
								<tr className="border-b">
									<th className={cn(headCell, "w-16 text-left")}>Rank</th>
									<th className={cn(headCell, "text-left")}>Member</th>
									<th
										className={cn(
											headCell,
											"hidden w-24 text-center lg:table-cell",
										)}
									>
										Class
									</th>
									<th
										className={cn(
											headCell,
											"hidden w-24 text-right sm:table-cell",
										)}
									>
										Events
									</th>
									<th className={cn(headCell, "w-28 text-right")}>Points</th>
								</tr>
							</thead>
							<tbody className="divide-y">
								{paginatedData.map((member) => {
									const rank =
										leaderboard?.findIndex((u) => u._id === member._id) ?? -1;
									const isYou = user?._id === member._id;
									return (
										<tr
											key={member._id}
											aria-current={isYou ? "true" : undefined}
											className={cn(
												"transition-colors",
												isYou ? "bg-ds-blue-100/50" : "hover:bg-muted/50",
											)}
										>
											<td className="whitespace-nowrap px-4 py-3">
												<span
													className={cn(
														"text-sm tabular-nums",
														rank < 3
															? "font-semibold text-foreground"
															: "text-muted-foreground",
													)}
												>
													{rank + 1}
												</span>
											</td>
											<td className="max-w-[260px] px-4 py-3">
												<div className="flex items-center gap-3">
													<Avatar>
														<AvatarImage src={member.avatar} alt="" />
														<AvatarFallback>
															<UserAvatarFallback
																name={member.name}
																className="size-full text-xs"
															/>
														</AvatarFallback>
													</Avatar>
													<div className="min-w-0">
														<div className="flex items-center gap-2">
															<p
																className="min-w-0 truncate text-sm font-medium text-foreground"
																title={member.name}
															>
																{member.name}
															</p>
															{isYou && (
																<span className="shrink-0 text-xs font-normal text-muted-foreground">
																	You
																</span>
															)}
														</div>
														<p
															className="truncate text-xs text-muted-foreground"
															title={member.major || undefined}
														>
															{member.major || "Member"}
														</p>
													</div>
												</div>
											</td>
											<td className="hidden px-4 py-3 text-center text-sm tabular-nums text-muted-foreground lg:table-cell">
												{member.graduationYear || "—"}
											</td>
											<td className="hidden px-4 py-3 text-right text-sm tabular-nums text-muted-foreground sm:table-cell">
												{formatNumber(member.eventsAttended || 0)}
											</td>
											<td className="px-4 py-3 text-right text-sm font-semibold tabular-nums text-foreground">
												{formatNumber(member.points)}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				) : (
					<div className="px-6 py-14 text-center">
						<p className="text-sm font-semibold text-foreground">
							{searchTerm ? "No Results" : "No Members Yet"}
						</p>
						<p className="mx-auto mt-1 max-w-xs break-words text-sm text-muted-foreground">
							{searchTerm
								? `No members match “${searchTerm}”. Try a different name or major.`
								: "Members will appear here once they earn points."}
						</p>
					</div>
				)}

				{totalPages > 1 && (
					<div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 sm:flex-row">
						<p className="text-xs tabular-nums text-muted-foreground">
							{formatNumber(startIndex + 1)}–
							{formatNumber(Math.min(endIndex, totalItems))} of{" "}
							{formatNumber(totalItems)}
						</p>
						<Pagination
							currentPage={effectivePage}
							totalPages={totalPages}
							onPageChange={setCurrentPage}
						/>
					</div>
				)}
			</section>
		</DashboardPage>
	);
}
