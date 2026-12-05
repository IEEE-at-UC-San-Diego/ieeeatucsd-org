import { SummaryStrip } from "@/components/dashboard/SummaryStrip";
import { formatNumber, pluralize } from "@/lib/formatters";
import type { SponsorStats } from "./types";

interface SponsorStatsCardsProps {
	stats: SponsorStats;
	loading?: boolean;
}

export function SponsorStatsCards({
	stats,
	loading = false,
}: SponsorStatsCardsProps) {
	return (
		<SummaryStrip
			loading={loading}
			items={[
				{
					label: pluralize(stats.totalSponsors, "sponsor"),
					value: formatNumber(stats.totalSponsors),
				},
				{ label: "Gold", value: formatNumber(stats.goldSponsors) },
				{ label: "Silver", value: formatNumber(stats.silverSponsors) },
				{ label: "Bronze", value: formatNumber(stats.bronzeSponsors) },
			]}
		/>
	);
}
