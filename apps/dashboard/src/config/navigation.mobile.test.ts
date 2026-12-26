import { describe, expect, it } from "vitest";
import {
	MOBILE_TAB_ITEMS,
	NAVIGATION_PATHS,
	shouldHideMobileTabBar,
} from "@/config/navigation";

describe("mobile navigation contract", () => {
	it("exposes four primary tab destinations including More", () => {
		expect(MOBILE_TAB_ITEMS.map((t) => t.id)).toEqual([
			"overview",
			"events",
			"reimburse",
			"more",
		]);
	});

	it("hides the tab bar on immersive routes", () => {
		expect(shouldHideMobileTabBar(NAVIGATION_PATHS.CONSTITUTION_BUILDER)).toBe(
			true,
		);
		expect(shouldHideMobileTabBar(NAVIGATION_PATHS.GET_STARTED)).toBe(true);
	});

	it("hides the tab bar for reimbursement task modes via search params", () => {
		expect(
			shouldHideMobileTabBar(
				NAVIGATION_PATHS.REIMBURSEMENT,
				new URLSearchParams("mode=create"),
			),
		).toBe(true);
		expect(
			shouldHideMobileTabBar(
				NAVIGATION_PATHS.REIMBURSEMENT,
				new URLSearchParams("mode=detail"),
			),
		).toBe(true);
		expect(shouldHideMobileTabBar(NAVIGATION_PATHS.REIMBURSEMENT)).toBe(false);
	});
});
