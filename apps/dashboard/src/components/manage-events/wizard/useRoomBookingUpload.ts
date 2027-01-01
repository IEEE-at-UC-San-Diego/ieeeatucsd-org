import { useCallback, useRef, useState } from "react";
import { ROOM_BOOKING_UPLOAD_TYPES } from "@/lib/uploadContentType";
import { uploadToStorage } from "./uploadToStorage";

export type RoomBookingUploadPhase =
	| { status: "idle" }
	| { status: "uploading" }
	| { status: "failed"; message: string };

const IDLE: RoomBookingUploadPhase = { status: "idle" };

function failureMessage(names: string[]) {
	const again = names.length === 1 ? "it" : "them";
	return `Couldn’t upload ${names.join(", ")}. Check your connection and add ${again} again in Logistics.`;
}

interface UseRoomBookingUploadOptions {
	generateUploadUrl: () => Promise<string>;
	/** Called once per upload with the files that were stored, if any were. */
	onUploaded: (storageIds: string[]) => void;
}

export function useRoomBookingUpload({
	generateUploadUrl,
	onUploaded,
}: UseRoomBookingUploadOptions) {
	const [phase, setPhase] = useState<RoomBookingUploadPhase>(IDLE);
	const running = useRef<object | null>(null);

	const uploadFiles = async (files: File[]) => {
		if (running.current) return;
		const upload = {};
		running.current = upload;
		setPhase({ status: "uploading" });

		const stored: string[] = [];
		const failed: string[] = [];
		for (const file of files) {
			try {
				stored.push(
					await uploadToStorage(
						generateUploadUrl,
						file,
						ROOM_BOOKING_UPLOAD_TYPES,
					),
				);
			} catch (error) {
				console.error("Failed to upload room booking file:", error);
				failed.push(file.name);
			}
			if (running.current !== upload) return;
		}

		running.current = null;
		if (stored.length > 0) onUploaded(stored);
		setPhase(
			failed.length > 0
				? { status: "failed", message: failureMessage(failed) }
				: IDLE,
		);
	};

	/** Forgets the upload, so a result that is still on its way is dropped. */
	const reset = useCallback(() => {
		running.current = null;
		setPhase(IDLE);
	}, []);

	return { phase, uploadFiles, reset };
}

export type RoomBookingUpload = ReturnType<typeof useRoomBookingUpload>;
