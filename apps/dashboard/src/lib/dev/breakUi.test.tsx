// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DotLabel } from "@/components/dashboard/DotLabel";
import { SponsorStatsCards } from "@/components/dashboard/manage-sponsors/SponsorStatsCards";
import { UserStatsCards } from "@/components/dashboard/manage-users/UserStatsCards";
import { UserTable } from "@/components/dashboard/manage-users/UserTable";
import { ActivityLedger } from "@/components/dashboard/overview/ActivityLedger";
import { StandingPanel } from "@/components/dashboard/overview/StandingPanel";
import {
	getInitials,
	UserAvatarFallback,
} from "@/components/dashboard/UserAvatarFallback";
import {
	formatCurrencyUSD,
	formatDate,
	formatFileSize,
	formatNumber,
	formatRelativeTime,
	pluralize,
} from "@/lib/formatters";
import { getBreakUiFixtures } from "./breakUiFixtures";

vi.mock("@/hooks/use-mobile", () => ({
	useIsMobile: () => false,
}));

describe("break-ui regression suite", () => {
	describe("getInitials", () => {
		it("handles realistic edge-case names without broken graphemes or suffixes", () => {
			expect(getInitials("Aleksandra Wiśniewska-Kowalczyk")).toBe("AW");
			expect(getInitials("Christopher Alexander Montgomery III")).toBe("CM");
			expect(getInitials("Charles Montgomery Jr.")).toBe("CM");
			expect(getInitials("Ólafur Darri Ólafsson")).toBe("ÓÓ");
			expect(getInitials("Đặng Thị Ngọc Hân")).toBe("ĐH");
			expect(getInitials("王秀英")).toBe("王");
			expect(getInitials("🦊 Fox")).toBe("🦊F");
			expect(getInitials("👩🏽‍💻 Priya")).toBe("👩🏽‍💻P");
			expect(getInitials("  Sam   Lee ")).toBe("SL");
			expect(getInitials("dana")).toBe("D");
			expect(getInitials("Jo")).toBe("J");
			expect(getInitials("J")).toBe("J");
			expect(getInitials("")).toBe("?");
			expect(getInitials("   ")).toBe("?");
			expect(getInitials(undefined)).toBe("?");
		});
	});

	describe("formatters edge cases", () => {
		it("guards non-finite numbers and invalid dates", () => {
			expect(formatNumber(1284)).toBe("1,284");
			expect(formatNumber(Number.NaN)).toBe("—");
			expect(formatCurrencyUSD(Number.POSITIVE_INFINITY)).toBe("—");
			expect(formatDate(Number.NaN)).toBe("—");
			expect(formatRelativeTime("not-a-date")).toBe("—");
			expect(formatFileSize(-10)).toBe(formatFileSize(0));
			expect(formatFileSize(Number.NaN)).toBe(formatFileSize(0));
		});

		it("pluralizes counts properly for 0, 1, and many", () => {
			expect(pluralize(0, "member")).toBe("members");
			expect(pluralize(1, "member")).toBe("member");
			expect(pluralize(1284, "member")).toBe("members");
			expect(pluralize(1, "point")).toBe("point");
			expect(pluralize(2, "point")).toBe("points");
		});
	});

	describe("dashboard components under worst-case, empty, one, and demo fixtures", () => {
		it("renders UserTable across all fixture modes with tooltips and formatted points", () => {
			for (const mode of ["demo", "worst", "empty", "one"] as const) {
				const fixtures = getBreakUiFixtures(mode);
				const { container, unmount } = render(
					<UserTable
						users={fixtures.users}
						sortConfig={{ field: "name", direction: "asc" }}
						onSort={() => {}}
						currentUserId={fixtures.users[0]?._id}
					/>,
				);
				if (mode === "worst") {
					expect(container.textContent).toContain("128,450");
					expect(container.textContent).not.toContain("NaN");
					const longEmailEl = container.querySelector(
						'[title="bartholomew.fitzgerald@northwind-industries-holdings.example.com"]',
					);
					expect(longEmailEl).not.toBeNull();
				}
				if (mode === "empty") {
					expect(container.textContent).toContain("No Users Found");
				}
				unmount();
			}
		});

		it("renders singular labels for count === 1 and formatted counts for worst case", () => {
			const one = getBreakUiFixtures("one");
			const { container: c1, unmount: u1 } = render(
				<>
					<UserStatsCards stats={one.userStats} />
					<SponsorStatsCards
						stats={{
							totalSponsors: 1,
							goldSponsors: 1,
							silverSponsors: 0,
							bronzeSponsors: 0,
						}}
					/>
				</>,
			);
			expect(c1.textContent).toContain("member");
			expect(c1.textContent).not.toContain("members");
			expect(c1.textContent).toContain("officer");
			expect(c1.textContent).not.toContain("officers");
			expect(c1.textContent).toContain("sponsor");
			expect(c1.textContent).not.toContain("sponsors");
			u1();

			const worst = getBreakUiFixtures("worst");
			const { container: c2, unmount: u2 } = render(
				<UserStatsCards stats={worst.userStats} />,
			);
			expect(c2.textContent).toContain("1,284");
			u2();
		});

		it("renders ActivityLedger and StandingPanel safely with NaN dates and extreme counts", () => {
			const worst = getBreakUiFixtures("worst");
			const { container } = render(
				<>
					<StandingPanel {...worst.standing} />
					<ActivityLedger items={worst.activities} />
					<UserAvatarFallback name="🦊 Fox" />
					<DotLabel tone="purple">Executive Officer</DotLabel>
				</>,
			);
			expect(container.textContent).toContain("#1,284");
			expect(container.textContent).toContain("+12,840");
			expect(container.textContent).toContain("🦊F");
			expect(container.textContent).not.toContain("NaN");
		});
	});
});
