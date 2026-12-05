import { SummaryStrip } from "@/components/dashboard/SummaryStrip";
import { formatNumber, pluralize } from "@/lib/formatters";
import type { UserStats } from "./types";

interface UserStatsCardsProps {
	stats: UserStats;
	loading?: boolean;
}

export function UserStatsCards({
	stats,
	loading = false,
}: UserStatsCardsProps) {
	return (
		<SummaryStrip
			loading={loading}
			items={[
				{
					label: pluralize(stats.totalMembers, "member"),
					value: formatNumber(stats.totalMembers),
				},
				{ label: "active", value: formatNumber(stats.activeMembers) },
				{
					label: pluralize(stats.officers, "officer"),
					value: formatNumber(stats.officers),
				},
				{ label: "new this month", value: formatNumber(stats.newThisMonth) },
			]}
		/>
	);
}
