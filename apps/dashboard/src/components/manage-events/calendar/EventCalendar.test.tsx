// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EventRequestMapping } from "../EventRequestMapping";
import { EventCalendar } from "./EventCalendar";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

function event(eventName: string, date: Date) {
	return EventRequestMapping.fromDocument({
		_id: eventName,
		eventName,
		startDate: date.getTime(),
	});
}

describe("EventCalendar", () => {
	it.each([
		["spring forward", 2, 8],
		["fall back", 10, 1],
	] as const)("groups by local start date across %s", (_, month, day) => {
		vi.setSystemTime(new Date(2026, month, day, 12));
		const events = [
			event("Late", new Date(2026, month, day, 23, 59)),
			event("Tomorrow", new Date(2026, month, day + 1)),
			event("Early", new Date(2026, month, day)),
			event("Yesterday", new Date(2026, month, day - 1, 23, 59)),
		];
		render(<EventCalendar events={events} defaultView="day" />);

		expect(screen.getByText("2 events")).toBeTruthy();
		expect(
			screen.getAllByText(/^(Early|Late)$/).map((node) => node.textContent),
		).toEqual(["Late", "Early"]);
		fireEvent.click(screen.getByLabelText("Next"));
		expect(screen.getByText("1 event")).toBeTruthy();
		expect(screen.getByText("Tomorrow")).toBeTruthy();
	});

	it("uses the same 14 local days for agenda markers, rows and empty state", () => {
		vi.setSystemTime(new Date(2026, 2, 1, 12));
		const outside = [
			event("Before", new Date(2026, 1, 28, 23, 59)),
			event("After", new Date(2026, 2, 15)),
		];
		const { rerender } = render(
			<EventCalendar events={outside} defaultView="agenda" />,
		);
		expect(screen.getByText(/No events in the next two weeks/)).toBeTruthy();

		const events = [
			...outside,
			event("Last", new Date(2026, 2, 14, 23, 59)),
			event("Later", new Date(2026, 2, 1, 23)),
			event("Earlier", new Date(2026, 2, 1)),
		];
		rerender(<EventCalendar events={events} defaultView="agenda" />);
		expect(screen.queryByText(/No events in the next two weeks/)).toBeNull();
		expect(
			screen
				.getAllByText(/^(Before|After|Last|Later|Earlier)$/)
				.map((node) => node.textContent),
		).toEqual(["Later", "Earlier", "Last"]);
		expect(
			screen
				.getByText("14")
				.parentElement?.querySelector('[aria-hidden="true"]'),
		).toBeTruthy();
	});

	it("keeps the first three events in input order in a spillover month cell", () => {
		vi.setSystemTime(new Date(2026, 3, 10));
		const events = [20, 15, 8, 9].map((hour) =>
			event(`Workshop ${hour}`, new Date(2026, 2, 31, hour)),
		);
		render(<EventCalendar events={events} defaultView="month" />);

		expect(
			screen.getAllByText(/^Workshop/).map((node) => node.textContent),
		).toEqual(["Workshop 20", "Workshop 15", "Workshop 8"]);
		expect(screen.getByText("+1 more")).toBeTruthy();
	});
});
