import { describe, expect, it } from "vitest";
import {
	getMajorFilterData,
	getMajorStats,
	groupSimilarMajors,
} from "./majorNormalization";

describe("groupSimilarMajors", () => {
	it("keeps interleaved votes in input order and lets a later spelling win", () => {
		const majors = [
			"computer scince",
			"Physics",
			" COMPUTER  science ",
			"",
			"Computer Scince",
			"computer science",
			"  ",
			"Computer Science",
		];
		expect([...groupSimilarMajors(majors)]).toEqual([
			[
				"Computer Science",
				[
					"Computer Scince",
					"Computer Science",
					"Computer Scince",
					"Computer Science",
					"Computer Science",
				],
			],
			["Physics", ["Physics"]],
		]);
		expect(getMajorStats(majors)).toEqual([
			{
				canonical: "Computer Science",
				count: 5,
				variants: ["Computer Science", "Computer Scince"],
			},
			{ canonical: "Physics", count: 1, variants: ["Physics"] },
		]);
	});

	it("breaks a tie by first appearance even if another spelling reaches the count first", () => {
		expect([...groupSimilarMajors(["Maths", "Math", "Math", "maths"])]).toEqual(
			[["Maths", ["Maths", "Math", "Math", "Maths"]]],
		);
	});

	it("matches against the first spelling, not a later winner or transitive match", () => {
		// Each adjacent pair is 80% similar, but the endpoints are only 60% similar.
		expect([
			...groupSimilarMajors(["Abcde", "Abcdf", "Abcdf", "Abcff"], 0.8),
		]).toEqual([
			["Abcdf", ["Abcde", "Abcdf", "Abcdf"]],
			["Abcff", ["Abcff"]],
		]);
	});

	it.each([0.80001, 1, 1.5, Number.NaN])(
		"keeps exact duplicates together at threshold %s",
		(threshold) => {
			expect([
				...groupSimilarMajors(["Math", "Maths", "MATH"], threshold),
			]).toEqual([
				["Math", ["Math", "Math"]],
				["Maths", ["Maths"]],
			]);
		},
	);

	it("accepts zero similarity at a custom threshold", () => {
		expect([...groupSimilarMajors(["Art", "Bio", "bio"], 0)]).toEqual([
			["Bio", ["Art", "Bio", "Bio"]],
		]);
	});
});

describe("getMajorFilterData", () => {
	it("returns ordered lookup entries and sorted, deduplicated options", () => {
		const { majorNormalizationMap, uniqueMajors } = getMajorFilterData(
			["Physics", "Art", "physic", "  ", "PHYSIC", "Biology"],
			0.85,
		);
		expect([...majorNormalizationMap]).toEqual([
			["Physics", "Physic"],
			["Physic", "Physic"],
			["Art", "Art"],
			["Biology", "Biology"],
		]);
		expect(uniqueMajors).toEqual(["Art", "Biology", "Physic"]);
	});

	it("preserves second-pass casing in the options when Unicode initials expand", () => {
		const { majorNormalizationMap, uniqueMajors } = getMajorFilterData(
			["ßcience", "Sscience"],
			1,
		);
		expect([...majorNormalizationMap]).toEqual([
			["SScience", "SScience"],
			["Sscience", "SScience"],
		]);
		expect(uniqueMajors).toEqual(["Sscience"]);
	});

	it("omits empty majors", () => {
		expect(getMajorFilterData(["", "  "])).toEqual({
			majorNormalizationMap: new Map(),
			uniqueMajors: [],
		});
	});
});
