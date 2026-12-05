import { cn } from "@/lib/utils";

interface UserAvatarFallbackProps {
	name: string;
	size?: "sm" | "md" | "lg" | string;
	className?: string;
}

const NAME_SUFFIXES = new Set([
	"jr",
	"sr",
	"ii",
	"iii",
	"iv",
	"v",
	"phd",
	"md",
	"esq",
]);

const graphemeSegmenter =
	typeof Intl !== "undefined" && "Segmenter" in Intl
		? new Intl.Segmenter("en", { granularity: "grapheme" })
		: null;

function firstGrapheme(token: string): string {
	if (!token) return "";
	if (graphemeSegmenter) {
		const first = graphemeSegmenter.segment(token)[Symbol.iterator]().next();
		return first.done ? "" : first.value.segment;
	}
	return Array.from(token)[0] ?? "";
}

export function getInitials(name: string | null | undefined): string {
	const rawParts = (name ?? "").trim().split(/\s+/).filter(Boolean);
	if (rawParts.length === 0) return "?";

	const parts = [...rawParts];
	while (
		parts.length > 1 &&
		NAME_SUFFIXES.has(parts[parts.length - 1].replace(/\.$/, "").toLowerCase())
	) {
		parts.pop();
	}

	if (parts.length === 1) {
		return firstGrapheme(parts[0]).toLocaleUpperCase() || "?";
	}
	return (
		(
			firstGrapheme(parts[0]) + firstGrapheme(parts[parts.length - 1])
		).toLocaleUpperCase() || "?"
	);
}

export function UserAvatarFallback({
	name,
	size = "md",
	className,
}: UserAvatarFallbackProps) {
	const sizeClasses: Record<string, string> = {
		sm: "h-6 w-6 text-xs",
		md: "h-8 w-8 text-sm",
		lg: "h-10 w-10 text-base",
	};

	const actualSize = sizeClasses[size] || sizeClasses.md;

	return (
		<div
			className={cn(
				"rounded-full bg-ds-blue-100 flex items-center justify-center text-tone-info font-semibold shrink-0",
				actualSize,
				className,
			)}
		>
			{getInitials(name)}
		</div>
	);
}
