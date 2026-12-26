// @vitest-environment jsdom
import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import Calendar from "./Calendar.jsx";

function event(eventName: string, start: Date) {
  return { _id: eventName, eventName, startDate: String(start.getTime()) };
}

function renderCalendar(today: Date, events: ReturnType<typeof event>[]) {
  // Vitest uses the classic JSX transform for this component.
  vi.stubGlobal("React", React);
  vi.setSystemTime(today);
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(() => root.unmount());
  flushSync(() => root.render(React.createElement(Calendar, { events })));

  return {
    visibleDays: () =>
      Array.from(
        container.querySelectorAll(".grid > div:has(button)"),
        (cell) => [
          cell.querySelector("span")?.textContent,
          ...Array.from(
            cell.querySelectorAll("button"),
            (button) => button.textContent,
          ),
        ],
      ),
    navigate: (label: string) =>
      flushSync(() =>
        container
          .querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!
          .click(),
      ),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shows the first three events by local start time, keeping ties in input order", () => {
  const { visibleDays } = renderCalendar(new Date(2026, 2, 8), [
    event("Late", new Date(2026, 2, 8, 23, 59)),
    event("Tie B", new Date(2026, 2, 8, 12)),
    event("Tie A", new Date(2026, 2, 8, 12)),
    event("Early", new Date(2026, 2, 8)),
    event("Tomorrow", new Date(2026, 2, 9)),
    event("Yesterday", new Date(2026, 2, 7, 23, 59)),
  ]);

  expect(visibleDays()).toEqual([
    ["7", "Yesterday"],
    ["8", "Early", "Tie B", "Tie A"],
    ["9", "Tomorrow"],
  ]);
});

it("keeps adjacent months empty and updates the grid across the year boundary", () => {
  const { visibleDays, navigate } = renderCalendar(new Date(2026, 11, 15), [
    event("November", new Date(2026, 10, 30, 23, 59)),
    event("December", new Date(2026, 11, 31, 23, 59)),
    event("January", new Date(2027, 0, 1)),
    event("Wrong year", new Date(2026, 0, 1)),
  ]);

  expect(visibleDays()).toEqual([["31", "December"]]);
  navigate("Next month");
  expect(visibleDays()).toEqual([["1", "January"]]);
  navigate("Previous month");
  expect(visibleDays()).toEqual([["31", "December"]]);
});
