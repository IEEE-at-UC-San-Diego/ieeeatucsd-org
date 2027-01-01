/**
 * @vitest-environment jsdom
 */

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/dashboard/ConfirmDialog";
import type { EventFormData, EventRequest, Invoice } from "../types";
import { EventRequestWizardModal } from "./EventRequestWizardModal";

vi.mock("@/hooks/useAuth", () => ({
	useAuth: () => ({ getAuthHeaders: () => ({}) }),
}));
vi.mock("@/hooks/useAuthedConvex", () => ({
	useAuthedMutation: () => async () => "https://storage.example.com/upload",
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<object>()),
	useBlocker: () => {},
}));

const KINDS = [
	{
		kind: "invoice",
		picker: "Upload invoice file",
		stepsFromStart: 3,
		failure: /Couldn’t upload your invoice/,
	},
	{
		kind: "room booking",
		picker: "Room booking files",
		stepsFromStart: 1,
		failure: /Couldn’t upload new\.pdf/,
	},
] as const;
type Kind = (typeof KINDS)[number];

const invoice = (id: string): Invoice => ({
	_id: id,
	vendor: id,
	items: [],
	tax: 0,
	tip: 0,
	invoiceFile: id,
	additionalFiles: [],
	subtotal: 0,
	total: 0,
	amount: 0,
	description: "",
});

const request = (name: string, files: string[] = []) =>
	({
		_id: name,
		eventName: name,
		eventDescription: "Description",
		eventType: "social",
		location: "EBU1",
		eventCode: "CODE",
		status: "submitted",
		startDate: Date.parse("2027-02-01T18:00:00Z"),
		endDate: Date.parse("2027-02-01T20:00:00Z"),
		willOrHaveRoomBooking: true,
		roomBookingFiles: files,
		invoices: files.map(invoice),
	}) as unknown as EventRequest;

let uploads: {
	answer: (response: Response) => void;
	lose: (error: Error) => void;
}[];
const onSubmit = vi.fn<(data: EventFormData) => Promise<void>>();
const onClose = vi.fn();

beforeEach(() => {
	uploads = [];
	onSubmit.mockResolvedValue(undefined);
	vi.spyOn(console, "error").mockImplementation(() => {});
	vi.stubGlobal(
		"fetch",
		() =>
			new Promise<Response>((answer, lose) => {
				uploads.push({ answer, lose });
			}),
	);
	vi.stubGlobal("matchMedia", () => ({
		matches: false,
		addEventListener: () => {},
		removeEventListener: () => {},
	}));
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const wizard = (initialData: EventRequest, isOpen = true) => (
	<ConfirmProvider>
		<EventRequestWizardModal
			isOpen={isOpen}
			onClose={onClose}
			onSubmit={onSubmit}
			initialData={initialData}
			aiEnabled={false}
		/>
	</ConfirmProvider>
);

async function click(name: string | RegExp) {
	await act(async () => {
		fireEvent.click(screen.getAllByRole("button", { name })[0]);
	});
}

async function openSection({ stepsFromStart }: Kind) {
	for (let i = 0; i < stepsFromStart; i++) await click("Next");
}

async function openReview() {
	while (screen.queryByRole("button", { name: "Next" })) await click("Next");
}

async function startUpload({ picker }: Kind, name = "new.pdf") {
	await act(async () => {
		const file = new File(["%PDF-1.4"], name, { type: "application/pdf" });
		fireEvent.change(screen.getByLabelText(picker), {
			target: { files: [file] },
		});
	});
	await vi.waitFor(() => expect(uploads).not.toEqual([]));
}

async function finishUpload(storageId: string) {
	const upload = uploads.shift();
	await act(async () => upload?.answer(Response.json({ storageId })));
}

async function failUpload() {
	const upload = uploads.shift();
	await act(async () => upload?.lose(new Error("Connection lost")));
}

async function submittedFiles({ kind }: Kind) {
	await openReview();
	await click("Update Request");
	const data = onSubmit.mock.calls[0][0];
	return kind === "invoice"
		? data.invoices.map((item) => item.invoiceFile)
		: data.roomBookingFiles;
}

describe.each(KINDS)("$kind uploads in the event request form", (kind) => {
	it("holds Submit until the upload finishes, and says why", async () => {
		render(wizard(request("First")));
		await openSection(kind);
		await startUpload(kind);
		await openReview();

		const waiting = screen.getByRole<HTMLButtonElement>("button", {
			name: "Waiting for Upload…",
		});
		expect(waiting.disabled).toBe(true);
		expect(screen.getByText(/You can submit when/)).toBeTruthy();
		await act(async () => fireEvent.click(waiting));
		expect(onSubmit).not.toHaveBeenCalled();

		await finishUpload("new");
		expect(screen.queryByText(/You can submit when/)).toBeNull();
		expect(await submittedFiles(kind)).toEqual(["new"]);
	});

	it("keeps a file that finishes while Remove is open for another one", async () => {
		render(wizard(request("First", ["old"])));
		await openSection(kind);
		await startUpload(kind);
		await click(/^Remove /);
		await finishUpload("new");
		await click(/^Remove /);
		expect(await submittedFiles(kind)).toEqual(["new"]);
	});

	it("keeps a removed file removed when a later upload finishes", async () => {
		render(wizard(request("First", ["old"])));
		await openSection(kind);
		await startUpload(kind);
		await click("Next");
		await click("Back");
		await click(/^Remove /);
		await click(/^Remove /);
		await finishUpload("new");
		expect(await submittedFiles(kind)).toEqual(["new"]);
	});

	it("takes one upload at a time, also after leaving the step", async () => {
		render(wizard(request("First")));
		await openSection(kind);
		await startUpload(kind);
		await click("Next");
		await click("Back");
		expect(
			screen.getByLabelText<HTMLInputElement>(kind.picker).disabled,
		).toBe(true);
	});

	it("asks before closing during an upload, and never files it under the next request", async () => {
		const view = render(wizard(request("First")));
		await openSection(kind);
		await startUpload(kind);
		await click("Cancel");
		expect(screen.getByText("Discard This Event Request?")).toBeTruthy();
		await click("Discard Changes");
		expect(onClose).toHaveBeenCalled();

		view.rerender(wizard(request("First"), false));
		view.rerender(wizard(request("Second", ["second"])));
		await openSection(kind);
		await finishUpload("new");
		expect(await submittedFiles(kind)).toEqual(["second"]);
	});

	it("shows a failed upload on its own step and on every other step", async () => {
		render(wizard(request("First")));
		await openSection(kind);
		await startUpload(kind);
		await click("Next");
		await failUpload();
		expect(screen.getByRole("alert").textContent).toMatch(kind.failure);
		await openReview();
		expect(screen.getByRole("alert").textContent).toMatch(kind.failure);
		while (!screen.queryByLabelText(kind.picker)) await click("Back");
		expect(screen.getByText(/Check your connection and/)).toBeTruthy();

		await startUpload(kind);
		await finishUpload("new");
		expect(screen.queryByText(/Check your connection and/)).toBeNull();
		expect(await submittedFiles(kind)).toEqual(["new"]);
	});
});

it("names only the room booking files that failed and keeps the others", async () => {
	const room = KINDS[1];
	render(wizard(request("First")));
	await openSection(room);
	await act(async () => {
		const files = ["good.pdf", "bad.pdf"].map(
			(name) => new File(["%PDF-1.4"], name, { type: "application/pdf" }),
		);
		fireEvent.change(screen.getByLabelText(room.picker), { target: { files } });
	});
	await vi.waitFor(() => expect(uploads).toHaveLength(1));
	await finishUpload("good");
	await vi.waitFor(() => expect(uploads).toHaveLength(1));
	const upload = uploads.shift();
	await act(async () => upload?.answer(new Response("", { status: 500 })));
	expect(screen.getByText(/Couldn’t upload bad\.pdf/)).toBeTruthy();
	expect(await submittedFiles(room)).toEqual(["good"]);
});
