// Locale is pinned so server-rendered and hydrated output match.
const LOCALE = "en-US";

type DateInput = number | string | Date;

const toDate = (value: DateInput) =>
	value instanceof Date ? value : new Date(value);

const currencyFormatter = new Intl.NumberFormat(LOCALE, {
	style: "currency",
	currency: "USD",
});
const numberFormatter = new Intl.NumberFormat(LOCALE);
const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
	year: "numeric",
	month: "short",
	day: "numeric",
});
const longDateFormatter = new Intl.DateTimeFormat(LOCALE, {
	weekday: "long",
	year: "numeric",
	month: "long",
	day: "numeric",
});
const shortDateFormatter = new Intl.DateTimeFormat(LOCALE, {
	month: "short",
	day: "numeric",
});
const dateTimeFormatter = new Intl.DateTimeFormat(LOCALE, {
	year: "numeric",
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
});
const timeFormatter = new Intl.DateTimeFormat(LOCALE, {
	hour: "numeric",
	minute: "2-digit",
});
const monthYearFormatter = new Intl.DateTimeFormat(LOCALE, {
	month: "long",
	year: "numeric",
});
const weekdayShortFormatter = new Intl.DateTimeFormat(LOCALE, {
	weekday: "short",
});
const relativeTimeFormatter = new Intl.RelativeTimeFormat(LOCALE, {
	numeric: "auto",
});

const pluralRules = new Intl.PluralRules(LOCALE);

export function pluralize(
	count: number,
	singular: string,
	plural: string = `${singular}s`,
): string {
	const safe = Number.isFinite(count) ? count : 0;
	return pluralRules.select(safe) === "one" ? singular : plural;
}

export function formatCurrencyUSD(amount: number): string {
	if (!Number.isFinite(amount)) return "—";
	return currencyFormatter.format(amount);
}

export function formatNumber(value: number): string {
	if (!Number.isFinite(value)) return "—";
	return numberFormatter.format(value);
}

function toValidDate(value: DateInput): Date | null {
	const date = toDate(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** "Nov 5, 2026" */
export function formatDate(value: DateInput): string {
	const date = toValidDate(value);
	return date ? dateFormatter.format(date) : "—";
}

/** "Thursday, November 5, 2026" */
export function formatLongDate(value: DateInput): string {
	const date = toValidDate(value);
	return date ? longDateFormatter.format(date) : "—";
}

/** "Nov 5" */
export function formatShortDate(value: DateInput): string {
	const date = toValidDate(value);
	return date ? shortDateFormatter.format(date) : "—";
}

/** "Nov 5, 2026, 3:30 PM" */
export function formatDateTime(value: DateInput): string {
	const date = toValidDate(value);
	return date ? dateTimeFormatter.format(date) : "—";
}

/** "3:30 PM" */
export function formatTime(value: DateInput): string {
	const date = toValidDate(value);
	return date ? timeFormatter.format(date) : "—";
}

/** "November 2026" */
export function formatMonthYear(value: DateInput): string {
	const date = toValidDate(value);
	return date ? monthYearFormatter.format(date) : "—";
}

/** "Thu" */
export function formatWeekdayShort(value: DateInput): string {
	const date = toValidDate(value);
	return date ? weekdayShortFormatter.format(date) : "—";
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	["year", 365 * 24 * 60 * 60 * 1000],
	["month", 30 * 24 * 60 * 60 * 1000],
	["week", 7 * 24 * 60 * 60 * 1000],
	["day", 24 * 60 * 60 * 1000],
	["hour", 60 * 60 * 1000],
	["minute", 60 * 1000],
];

/** "3 hours ago", "in 2 days", "now" */
export function formatRelativeTime(
	value: DateInput,
	now: number = Date.now(),
): string {
	const date = toValidDate(value);
	if (!date) return "—";
	const diff = date.getTime() - now;
	for (const [unit, ms] of RELATIVE_UNITS) {
		if (Math.abs(diff) >= ms) {
			return relativeTimeFormatter.format(Math.round(diff / ms), unit);
		}
	}
	return relativeTimeFormatter.format(0, "second");
}

const FILE_SIZE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;
const fileSizeFormatters = FILE_SIZE_UNITS.map(
	(unit) =>
		new Intl.NumberFormat(LOCALE, {
			style: "unit",
			unit,
			unitDisplay: "short",
			maximumFractionDigits: 1,
		}),
);

/** "1.2 MB" */
export function formatFileSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 0) {
		return fileSizeFormatters[0].format(0);
	}
	let index = 0;
	let value = bytes;
	while (value >= 1024 && index < FILE_SIZE_UNITS.length - 1) {
		value /= 1024;
		index++;
	}
	return fileSizeFormatters[index].format(value);
}

export function formatDateDisplay(timestamp: number | undefined): string {
	if (
		timestamp === undefined ||
		timestamp === null ||
		!Number.isFinite(timestamp)
	)
		return "N/A";
	return formatDate(timestamp);
}

export function formatDateTimeDisplay(timestamp: number | undefined): string {
	if (
		timestamp === undefined ||
		timestamp === null ||
		!Number.isFinite(timestamp)
	)
		return "N/A";
	return formatDateTime(timestamp);
}
