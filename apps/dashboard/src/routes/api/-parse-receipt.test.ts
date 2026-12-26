import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handle } from "./parse-receipt";

const requireApiAuthMock = vi.hoisted(() => vi.fn());

vi.mock(import("@/server/auth"), async (importOriginal) => ({
	...(await importOriginal()),
	requireApiAuth: requireApiAuthMock,
}));

const JPEG_DATA_URL = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

function modelResponse() {
	return new Response(
		JSON.stringify({
			choices: [
				{
					message: {
						content: JSON.stringify({
							vendorName: "Campus Cafe",
							total: 4.5,
						}),
					},
				},
			],
		}),
		{ status: 200, headers: { "Content-Type": "application/json" } },
	);
}

describe("POST /api/parse-receipt", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
	});

	beforeEach(() => {
		vi.stubEnv("OPENROUTER_API_KEY", "test-key");
	});

	it("sends the receipt to google/gemini-3.8-flash", async () => {
		requireApiAuthMock.mockResolvedValue({
			body: { imageUrl: JPEG_DATA_URL },
			user: { aiFeaturesEnabled: true },
		});
		const fetchMock = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(modelResponse());

		const response = await handle({
			request: new Request("http://localhost/api/parse-receipt", {
				method: "POST",
				body: JSON.stringify({ imageUrl: JPEG_DATA_URL }),
			}),
		});

		expect(response.status).toBe(200);
		const init = fetchMock.mock.calls.find(([url]) =>
			String(url).includes("openrouter.ai/api/v1/chat/completions"),
		)?.[1];
		expect(init?.signal).toBeInstanceOf(AbortSignal);
		const body = JSON.parse(String(init?.body));
		expect(body.model).toBe("google/gemini-3.8-flash");
		expect(body.response_format).toEqual({ type: "json_object" });
		expect(body.temperature).toBe(0);
		expect(body.reasoning).toEqual({ effort: "low", exclude: true });
	});

	it("returns 504 when the OpenRouter fetch times out", async () => {
		requireApiAuthMock.mockResolvedValue({
			body: { imageUrl: JPEG_DATA_URL },
			user: { aiFeaturesEnabled: true },
		});
		vi.spyOn(globalThis, "fetch").mockRejectedValue(
			new DOMException(
				"The operation was aborted due to timeout",
				"TimeoutError",
			),
		);

		const response = await handle({
			request: new Request("http://localhost/api/parse-receipt", {
				method: "POST",
				body: JSON.stringify({ imageUrl: JPEG_DATA_URL }),
			}),
		});

		expect(response.status).toBe(504);
		const payload = (await response.json()) as { error: string };
		expect(payload.error).toBe("The receipt scan timed out. Try again.");
	});
});
