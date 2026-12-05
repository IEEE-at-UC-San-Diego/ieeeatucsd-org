import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { cn } from "@/lib/utils";

/**
 * Compact shell banner for offline / standalone network loss.
 * Does not block interaction — pages still render cached data when available.
 */
export function NetworkStatusBanner({ className }: { className?: string }) {
	const isOnline = useOnlineStatus();

	if (isOnline) return null;

	return (
		<output
			aria-live="polite"
			className={cn(
				"fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 border-b border-ds-amber-100/80 bg-ds-amber-100/95 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] text-center text-xs font-medium text-tone-warning shadow-raised backdrop-blur-sm",
				className,
			)}
		>
			<WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden />
			<span>
				You’re offline — reconnect to load new data or submit changes.
			</span>
		</output>
	);
}
