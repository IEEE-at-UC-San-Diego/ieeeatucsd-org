import type { Id } from "@convex/_generated/dataModel";
import type {
	OfficerTeam,
	SponsorDomain,
	SponsorTier,
	UserRole,
	UserStats,
	UserStatus,
} from "@/components/dashboard/manage-users/types";
import type { ActivityItem } from "@/components/dashboard/overview/ActivityLedger";

export type BreakUiDatasetMode = "demo" | "worst" | "empty" | "one" | "huge";

export interface BreakUiUserRow {
	_id: Id<"users">;
	name: string;
	email: string;
	role: UserRole;
	position?: string;
	status: UserStatus;
	pid?: string;
	memberId?: string;
	major?: string;
	graduationYear?: number;
	points?: number;
	team?: OfficerTeam;
	avatar?: string;
	lastLogin?: number;
	joinDate?: number;
	eventsAttended?: number;
}

export interface BreakUiFixtureSet {
	users: BreakUiUserRow[];
	userStats: UserStats;
	sponsors: SponsorDomain[];
	activities: ActivityItem[];
	standing: {
		points: number;
		pointsLast30Days: number;
		rank: number | null;
		totalMembers: number | null;
		eventsAttended: number;
		lastEventAt: number | null;
	};
}

const NOW = Date.UTC(2026, 11, 5, 12, 0, 0);

const DEMO_USERS: BreakUiUserRow[] = [
	{
		_id: "user_demo_1" as Id<"users">,
		name: "Jane Doe",
		email: "jane@ucsd.edu",
		role: "Executive Officer",
		position: "President",
		status: "active",
		pid: "A12345678",
		points: 240,
		lastLogin: NOW - 2 * 60 * 60 * 1000,
	},
	{
		_id: "user_demo_2" as Id<"users">,
		name: "Alex Chen",
		email: "achen@ucsd.edu",
		role: "General Officer",
		position: "Events Chair",
		status: "active",
		points: 185,
		lastLogin: NOW - 24 * 60 * 60 * 1000,
	},
	{
		_id: "user_demo_3" as Id<"users">,
		name: "Maya Patel",
		email: "mpatel@ucsd.edu",
		role: "Member",
		status: "active",
		points: 95,
		lastLogin: NOW - 3 * 24 * 60 * 60 * 1000,
	},
];

const WORST_USERS: BreakUiUserRow[] = [
	{
		_id: "user_worst_1" as Id<"users">,
		name: "Aleksandra Wiśniewska-Kowalczyk",
		email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
		role: "Executive Officer",
		position: "Senior Product Design Engineer, Platform Infrastructure",
		status: "active",
		pid: "A99999999999999",
		memberId: "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f",
		points: 128450,
		avatar: "https://example.invalid/404-avatar.png",
		lastLogin: NOW - 5 * 60 * 1000,
	},
	{
		_id: "user_worst_2" as Id<"users">,
		name: "Christopher Alexander Montgomery III",
		email: "first.last+billing-notifications@example.com",
		role: "Administrator",
		position: "VP Operations",
		status: "active",
		points: 1284,
		lastLogin: 0,
	},
	{
		_id: "user_worst_3" as Id<"users">,
		name: "Đặng Thị Ngọc Hân",
		email: "ops@sub.department.region.example.test",
		role: "Member at Large",
		status: "inactive",
		points: 1,
		lastLogin: NOW + 3 * 24 * 60 * 60 * 1000,
	},
	{
		_id: "user_worst_4" as Id<"users">,
		name: "🦊 Fox",
		email: "a@b.test",
		role: "General Officer",
		status: "suspended",
		points: 0,
	},
	{
		_id: "user_worst_5" as Id<"users">,
		name: "👩🏽‍💻 Priya",
		email: "priya@example.org",
		role: "Past Officer",
		status: "active",
		points: Number.NaN,
		lastLogin: NOW - 400 * 24 * 60 * 60 * 1000,
	},
	{
		_id: "user_worst_6" as Id<"users">,
		name: "Jo",
		email: "jo@example.com",
		role: "Member",
		status: "active",
		points: 42,
	},
	{
		_id: "user_worst_7" as Id<"users">,
		name: "J",
		email: "j@example.com",
		role: "Sponsor",
		status: "active",
		points: 999999,
	},
	{
		_id: "user_worst_8" as Id<"users">,
		name: "王秀英",
		email: "xiuying@example.org",
		role: "Member",
		status: "active",
		points: 510,
	},
	{
		_id: "user_worst_9" as Id<"users">,
		name: "نور الهدى عبد الرحمن",
		email: "noor@example.org",
		role: "Member",
		status: "active",
		points: 320,
	},
	{
		_id: "user_worst_10" as Id<"users">,
		name: "  Sam   Lee ",
		email: "sam.lee@example.com",
		role: "Member",
		status: "active",
		points: 15,
	},
	{
		_id: "user_worst_11" as Id<"users">,
		name: "",
		email: "missing-name@example.test",
		role: "Member",
		status: "inactive",
		points: 0,
	},
];

const DEMO_SPONSORS: SponsorDomain[] = [
	{
		organizationName: "Qualcomm",
		domain: "qualcomm.com",
		sponsorTier: "Gold",
	},
	{
		organizationName: "Northrop Grumman",
		domain: "ngc.com",
		sponsorTier: "Silver",
	},
];

const WORST_SPONSORS: SponsorDomain[] = [
	{
		organizationName:
			"Northwind-Industries Semiconductor & Embedded Systems Holdings International LLC",
		domain:
			"sub.department.engineering.northwind-industries-holdings.example.com",
		sponsorTier: "Diamond",
	},
	{
		organizationName: "<b>Acme &amp; Co.</b>",
		domain: "a.test",
		sponsorTier: "Platinum",
	},
	{
		organizationName: "Benachrichtigungseinstellungen GmbH",
		domain: "benachrichtigungseinstellungen.example.org",
		sponsorTier: "Bronze",
	},
];

const DEMO_ACTIVITIES: ActivityItem[] = [
	{
		type: "event",
		title: "PCB Soldering Workshop",
		description: "Checked in at EnVision Studio",
		date: NOW - 2 * 24 * 60 * 60 * 1000,
		points: 15,
	},
	{
		type: "reimbursement",
		title: "Pizza for General Body Meeting",
		description: "Approved · $142.50",
		date: NOW - 5 * 24 * 60 * 60 * 1000,
	},
];

const WORST_ACTIVITIES: ActivityItem[] = [
	{
		type: "event",
		title:
			"Q3 Hardware Design Review & Autonomous Robotics Interoperability Symposium — FINAL (revised) v12 [approved]",
		description:
			"https://example.com/workspaces/ieee/events/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved",
		date: NOW,
		points: 12840,
	},
	{
		type: "reimbursement",
		title: "Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf",
		description:
			"Submitted by bartholomew.fitzgerald@northwind-industries-holdings.example.com",
		date: Number.NaN,
		points: 1,
	},
	{
		type: "fund_deposit",
		title: "<script>alert(1)</script> &amp; **bold**",
		description:
			"Đặng Thị Ngọc Hân — Paramètres de confidentialité et de sécurité",
		date: 0,
	},
];

function buildHugeUsers(count: number): BreakUiUserRow[] {
	const roles: UserRole[] = [
		"Member",
		"General Officer",
		"Executive Officer",
		"Member at Large",
		"Past Officer",
		"Sponsor",
		"Administrator",
	];
	return Array.from({ length: count }, (_, idx) => {
		const template = WORST_USERS[idx % WORST_USERS.length];
		return {
			...template,
			_id: `user_huge_${idx + 1}` as Id<"users">,
			name: idx < WORST_USERS.length ? template.name : `Member #${idx + 1}`,
			email: `member.${idx + 1}@example.test`,
			role: roles[idx % roles.length],
			points: (count - idx) * 10,
		};
	});
}

export function getBreakUiFixtures(
	mode: BreakUiDatasetMode,
): BreakUiFixtureSet {
	switch (mode) {
		case "empty":
			return {
				users: [],
				userStats: {
					totalMembers: 0,
					activeMembers: 0,
					officers: 0,
					newThisMonth: 0,
				},
				sponsors: [],
				activities: [],
				standing: {
					points: 0,
					pointsLast30Days: 0,
					rank: null,
					totalMembers: 0,
					eventsAttended: 0,
					lastEventAt: null,
				},
			};
		case "one":
			return {
				users: [DEMO_USERS[0]],
				userStats: {
					totalMembers: 1,
					activeMembers: 1,
					officers: 1,
					newThisMonth: 1,
				},
				sponsors: [DEMO_SPONSORS[0]],
				activities: [
					{
						type: "event",
						title: "General Body Meeting",
						description: "Checked in",
						date: NOW - 60 * 60 * 1000,
						points: 1,
					},
				],
				standing: {
					points: 1,
					pointsLast30Days: 1,
					rank: 1,
					totalMembers: 1,
					eventsAttended: 1,
					lastEventAt: NOW - 60 * 60 * 1000,
				},
			};
		case "worst":
			return {
				users: WORST_USERS,
				userStats: {
					totalMembers: 1284,
					activeMembers: 1098,
					officers: 42,
					newThisMonth: 128,
				},
				sponsors: WORST_SPONSORS,
				activities: WORST_ACTIVITIES,
				standing: {
					points: 128450,
					pointsLast30Days: 12840,
					rank: 1284,
					totalMembers: 1284,
					eventsAttended: 1024,
					lastEventAt: NOW,
				},
			};
		case "huge":
			return {
				users: buildHugeUsers(1000),
				userStats: {
					totalMembers: 1000,
					activeMembers: 892,
					officers: 64,
					newThisMonth: 140,
				},
				sponsors: WORST_SPONSORS,
				activities: WORST_ACTIVITIES,
				standing: {
					points: 999999,
					pointsLast30Days: 50000,
					rank: 1,
					totalMembers: 1000,
					eventsAttended: 365,
					lastEventAt: NOW,
				},
			};
		default:
			return {
				users: DEMO_USERS,
				userStats: {
					totalMembers: 22,
					activeMembers: 21,
					officers: 6,
					newThisMonth: 4,
				},
				sponsors: DEMO_SPONSORS,
				activities: DEMO_ACTIVITIES,
				standing: {
					points: 240,
					pointsLast30Days: 45,
					rank: 12,
					totalMembers: 148,
					eventsAttended: 9,
					lastEventAt: NOW - 2 * 24 * 60 * 60 * 1000,
				},
			};
	}
}

export const BREAK_UI_MODES: ReadonlyArray<{
	id: BreakUiDatasetMode;
	label: string;
}> = [
	{ id: "demo", label: "Demo data" },
	{ id: "worst", label: "Worst case" },
	{ id: "empty", label: "Empty" },
	{ id: "one", label: "One" },
	{ id: "huge", label: "1,000 rows" },
];

export type BreakUiSponsorRow = SponsorDomain & {
	_id: Id<"sponsorDomains">;
	_creationTime: number;
	createdBy: string;
};

export function toBreakUiSponsorRows(
	sponsors: SponsorDomain[],
): BreakUiSponsorRow[] {
	return sponsors.map((s, idx) => ({
		...s,
		_id: `sponsor_${idx}` as Id<"sponsorDomains">,
		_creationTime: NOW - idx * 86_400_000,
		createdBy: "dev_fixture",
		sponsorTier: s.sponsorTier as SponsorTier,
	}));
}
