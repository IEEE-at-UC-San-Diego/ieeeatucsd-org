import {
	type InvoiceUploadPhase,
	isInvoiceUploadBusy,
} from "../wizard/invoiceUploadState";
import type { RoomBookingUploadPhase } from "../wizard/useRoomBookingUpload";

const LOGISTICS_STEP = 3;
const FUNDING_STEP = 5;
const REVIEW_STEP = 6;

export interface AttachmentUploads {
	invoice: InvoiceUploadPhase;
	roomBooking: RoomBookingUploadPhase;
}

export function isUploadRunning({ invoice, roomBooking }: AttachmentUploads) {
	return isInvoiceUploadBusy(invoice) || roomBooking.status === "uploading";
}

/** Why Submit is waiting. Null on every step that has no Submit button. */
export function submitWaitMessage(step: number, uploads: AttachmentUploads) {
	return step === REVIEW_STEP && isUploadRunning(uploads)
		? "Your files are still uploading. You can submit when they finish."
		: null;
}

/** Failed uploads whose own step, which shows the message itself, isn’t open. */
export function failedUploadMessages(
	step: number,
	{ invoice, roomBooking }: AttachmentUploads,
): string[] {
	const messages: string[] = [];
	if (step !== LOGISTICS_STEP && roomBooking.status === "failed") {
		messages.push(roomBooking.message);
	}
	if (
		step !== FUNDING_STEP &&
		invoice.status === "failed" &&
		invoice.stage === "upload"
	) {
		messages.push(
			"Couldn’t upload your invoice. Check your connection and add it again in Funding.",
		);
	}
	return messages;
}
