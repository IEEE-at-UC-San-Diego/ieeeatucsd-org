import { contentTypeForUpload } from "@/lib/uploadContentType";

/** Resolves to the Convex storage ID. Rejects when the file wasn’t stored. */
export async function uploadToStorage(
	generateUploadUrl: () => Promise<string>,
	file: File,
	allowedTypes: ReadonlySet<string>,
): Promise<string> {
	const uploadUrl = await generateUploadUrl();
	const response = await fetch(uploadUrl, {
		method: "POST",
		headers: { "Content-Type": contentTypeForUpload(file, allowedTypes) },
		body: file,
	});
	if (!response.ok) {
		throw new Error("Upload failed");
	}
	const { storageId } = await response.json();
	if (typeof storageId !== "string") {
		throw new Error("Upload returned no storage ID");
	}
	return storageId;
}
