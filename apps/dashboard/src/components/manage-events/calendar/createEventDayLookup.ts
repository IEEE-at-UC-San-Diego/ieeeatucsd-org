import { startOfDay } from "date-fns";
import type { EventRequest } from "../types";

export function createEventDayLookup(events: readonly EventRequest[]) {
	const byDay = new Map<number, EventRequest[]>();
	for (const event of events) {
		const key = startOfDay(event.startDate).getTime();
		const items = byDay.get(key);
		if (items) items.push(event);
		else byDay.set(key, [event]);
	}

	return (day: Date): readonly EventRequest[] =>
		byDay.get(startOfDay(day).getTime()) ?? [];
}
