import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
	process.env.LOGTO_ENDPOINT = "https://logto.test";
	process.env.CONVEX_URL = "https://convex.test";
	process.env.CONVEX_SESSION_SECRET = "test-secret";
	process.env.RESEND_API_KEY = "re_test";
});

import { Route } from "./notify";

const users = [
	{ logtoId: "mia", name: "Mia", email: "mia@test.dev", role: "Member" },
	{ logtoId: "sam", name: "Sam", email: "sam@test.dev", role: "Sponsor" },
	{
		logtoId: "gus",
		name: "Gus",
		email: "gus@test.dev",
		role: "General Officer",
	},
];

const request = (id: string, submittedBy: string, status = "submitted") => ({
	_id: id,
	title: "Pizza",
	totalAmount: 42,
	department: "events",
	paymentMethod: "Zelle",
	additionalInfo: "For the fall social",
	submittedBy,
	status,
});
const reimbursements = [
	request("mia-open", "mia"),
	request("mia-approved", "mia", "approved"),
	request("sam-open", "sam"),
	request("gus-open", "gus"),
];

const convexQueries: Record<string, (args: Record<string, string>) => unknown> =
	{
		"users:getMe": ({ logtoId }) => users.find((u) => u.logtoId === logtoId),
		"users:getByLogtoId": ({ targetLogtoId }) =>
			users.find((u) => u.logtoId === targetLogtoId),
		"reimbursements:listMine": ({ logtoId }) =>
			reimbursements.filter((r) => r.submittedBy === logtoId),
	};

type Email = { to: string[]; subject: string; html: string };
let emails: Email[];

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
	const url = new URL(input instanceof Request ? input.url : input);
	if (url.href === "https://logto.test/oidc/me") {
		const sub = new Headers(init?.headers).get("authorization")?.slice(7);
		return Response.json({ sub });
	}
	if (url.href === "https://convex.test/api/query") {
		const { path, args } = JSON.parse(String(init?.body));
		const query = convexQueries[path];
		if (!query) throw new Error(`Unexpected Convex query: ${path}`);
		return Response.json({ status: "success", value: query(args[0]) ?? null });
	}
	if (url.pathname === "/emails") {
		emails.push(JSON.parse(String(init?.body)));
		return Response.json({ id: "email" });
	}
	throw new Error(`Unexpected request: ${url}`);
}

async function notify(sub: string, body: Record<string, unknown>) {
	const { POST } = Route.options.server?.handlers as unknown as {
		POST: (ctx: { request: Request }) => Promise<Response>;
	};
	return await POST({
		request: new Request("http://localhost/api/email/notify", {
			method: "POST",
			headers: { Authorization: `Bearer ${sub}` },
			body: JSON.stringify(body),
		}),
	});
}

const formFields = {
	title: "Pizza",
	totalAmount: 42,
	department: "events",
	paymentMethod: "Zelle",
	additionalInfo: "For the fall social",
};

beforeEach(() => {
	emails = [];
	vi.stubGlobal("fetch", fakeFetch);
});

describe("POST /api/email/notify", () => {
	it("sends a Member's submission the same emails as an officer's", async () => {
		const officer = await notify("gus", {
			type: "reimbursement_submitted",
			reimbursementId: "gus-open",
			...formFields,
			submitterName: "Gus",
			submitterEmail: "gus@test.dev",
		});
		const officerEmails = emails;
		emails = [];
		const member = await notify("mia", {
			type: "reimbursement_submitted",
			reimbursementId: "mia-open",
		});

		expect([officer.status, member.status]).toEqual([200, 200]);
		expect(emails.map((e) => e.to)).toEqual([
			["treasurer@ieeeatucsd.org"],
			["mia@test.dev"],
		]);
		const asMember = JSON.stringify(officerEmails)
			.replaceAll("Gus", "Mia")
			.replaceAll("gus", "mia");
		expect(JSON.stringify(emails)).toBe(asMember);
	});

	it("emails for every other role that isn't an officer", async () => {
		const response = await notify("sam", {
			type: "reimbursement_submitted",
			reimbursementId: "sam-open",
		});

		expect(response.status).toBe(200);
		expect(emails.map((e) => e.to)).toEqual([
			["treasurer@ieeeatucsd.org"],
			["sam@test.dev"],
		]);
	});

	it("ignores recipients and content a Member puts in the request", async () => {
		await notify("mia", {
			type: "reimbursement_submitted",
			reimbursementId: "mia-open",
			title: "FORGED",
			totalAmount: 99999,
			department: "FORGED",
			paymentMethod: "FORGED",
			additionalInfo: "FORGED",
			submitterName: "FORGED",
			submitterEmail: "forged@test.dev",
			submittedBy: "gus",
		});

		expect(emails.map((e) => e.to)).toEqual([
			["treasurer@ieeeatucsd.org"],
			["mia@test.dev"],
		]);
		expect(JSON.stringify(emails)).not.toMatch(/forged|99,999|gus/i);
	});

	it.each([
		["someone else's request", "gus-open"],
		["a request that is no longer waiting for review", "mia-approved"],
		["a request that doesn't exist", "nope"],
		["no request", undefined],
	])("refuses a Member for %s", async (_, reimbursementId) => {
		const response = await notify("mia", {
			type: "reimbursement_submitted",
			reimbursementId,
			...formFields,
			submitterName: "Mia",
			submitterEmail: "mia@test.dev",
		});

		expect(response.status).toBe(403);
		expect(emails).toEqual([]);
	});

	it.each([
		"reimbursement_status_changed",
		"fund_request_submitted",
		"fund_request_status_changed",
		"event_request_submitted",
		"event_request_status_changed",
		"event_request_edited",
		"graphics_uploaded",
		"audit_request",
		undefined,
	])("refuses a Member for type %s", async (type) => {
		const response = await notify("mia", {
			type,
			reimbursementId: "mia-open",
			...formFields,
			submitterName: "Mia",
			submitterEmail: "mia@test.dev",
		});

		expect(response.status).toBe(403);
		expect(emails).toEqual([]);
	});

	it("still lets an officer email another person about their request", async () => {
		const response = await notify("gus", {
			type: "reimbursement_status_changed",
			reimbursementId: "mia-open",
			...formFields,
			newStatus: "approved",
			submittedBy: "mia",
		});

		expect(response.status).toBe(200);
		expect(emails.map((e) => [e.to, e.subject])).toEqual([
			[["mia@test.dev"], "Reimbursement Approved: Pizza"],
		]);
	});
});
