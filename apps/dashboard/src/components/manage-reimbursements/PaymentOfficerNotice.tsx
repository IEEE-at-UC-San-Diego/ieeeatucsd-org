import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/formatters";

export function PaymentOfficerNotice({
	paid,
	officerName,
	since,
	isTakingOver,
	onTakeOver,
}: {
	paid: boolean;
	officerName: string;
	since: number;
	isTakingOver: boolean;
	onTakeOver: () => void;
}) {
	return (
		<section
			role="status"
			className="flex shrink-0 flex-col gap-3 border-b border-ds-amber-400 bg-ds-amber-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
		>
			<div className="flex items-start gap-3">
				<AlertCircle className="mt-0.5 size-4 shrink-0 text-tone-warning" />
				<div className="space-y-1">
					<h3 className="text-sm font-semibold leading-5 text-foreground">
						{paid
							? `${officerName} already paid this request`
							: `${officerName} is paying this request`}
					</h3>
					<p className="max-w-prose text-xs leading-5 text-pretty text-muted-foreground">
						{paid
							? `Recorded ${formatDateTime(since)}. Don’t send the money again.`
							: `Started ${formatDateTime(since)}. Don’t send the money unless you take over.`}
					</p>
				</div>
			</div>
			{!paid && (
				<Button
					size="sm"
					variant="outline"
					className="h-11 w-full shrink-0 sm:h-8 sm:w-auto"
					onClick={onTakeOver}
					disabled={isTakingOver}
				>
					{isTakingOver ? <Loader2 className="size-4 animate-spin" /> : null}
					Take Over Payment
				</Button>
			)}
		</section>
	);
}
