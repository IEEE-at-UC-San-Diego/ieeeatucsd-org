import { SummaryStrip } from "@/components/dashboard/SummaryStrip";
import { formatNumber, pluralize } from "@/lib/formatters";
import type { EventStats } from "../types";

interface EventStatsCardsProps {
	stats: EventStats;
	loading?: boolean;
}

export function EventStatsCards({
	stats,
	loading = false,
}: EventStatsCardsProps) {
	return (
		<SummaryStrip
			loading={loading}
			items={[
				{
					label: pluralize(stats.totalEvents, "event"),
					value: formatNumber(stats.totalEvents),
				},
				{ label: "published", value: formatNumber(stats.publishedEvents) },
				{
					label: pluralize(stats.totalAttendees, "attendee"),
					value: formatNumber(stats.totalAttendees),
				},
			]}
		/>
	);
}
