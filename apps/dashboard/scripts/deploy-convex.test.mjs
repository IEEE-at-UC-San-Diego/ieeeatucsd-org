import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	buildConvexDeployEnv,
	resolveConvexBin,
	resolveConvexDeploy,
} from "./deploy-convex.mjs";

const dashboardRoot = path.dirname(
	path.dirname(fileURLToPath(import.meta.url)),
);

describe("resolveConvexDeploy", () => {
	it("skips when DEPLOY_CONVEX and CONVEX_SELF_HOSTED_ADMIN_KEY are unset", () => {
		const result = resolveConvexDeploy({});
		expect(result.action).toBe("skip");
		expect(result.message).toContain("CONVEX_SELF_HOSTED_ADMIN_KEY is unset");
	});

	it("auto-deploys when DEPLOY_CONVEX is unset and credentials are present", () => {
		expect(
			resolveConvexDeploy({
				CONVEX_SELF_HOSTED_URL: "https://convex.internal",
				VITE_CONVEX_URL: "https://convex.example.com",
				CONVEX_SELF_HOSTED_ADMIN_KEY: " secret ",
			}),
		).toEqual({
			action: "deploy",
			url: "https://convex.internal",
			adminKey: "secret",
		});
	});

	it("auto-deploys with VITE_CONVEX_URL fallback when CONVEX_SELF_HOSTED_URL is empty", () => {
		expect(
			resolveConvexDeploy({
				VITE_CONVEX_URL: "https://convex.example.com",
				CONVEX_SELF_HOSTED_ADMIN_KEY: "secret",
			}),
		).toEqual({
			action: "deploy",
			url: "https://convex.example.com",
			adminKey: "secret",
		});
	});

	it("fails in auto mode when admin key is set without any Convex URL", () => {
		const result = resolveConvexDeploy({
			CONVEX_SELF_HOSTED_ADMIN_KEY: "secret",
		});
		expect(result.action).toBe("fail");
		expect(result.message).toContain("CONVEX_SELF_HOSTED_URL");
	});

	it("skips when DEPLOY_CONVEX is explicitly disabled even with credentials", () => {
		for (const value of ["0", "false", "no", "off", " FALSE "]) {
			expect(
				resolveConvexDeploy({
					DEPLOY_CONVEX: value,
					CONVEX_SELF_HOSTED_URL: "https://convex.example.com",
					CONVEX_SELF_HOSTED_ADMIN_KEY: "secret",
				}),
			).toEqual({
				action: "skip",
				message: "Skipping Convex deploy (DEPLOY_CONVEX is disabled).",
			});
		}
	});

	it("fails when DEPLOY_CONVEX is an unrecognized value", () => {
		const result = resolveConvexDeploy({
			DEPLOY_CONVEX: "maybe",
			CONVEX_SELF_HOSTED_URL: "https://convex.example.com",
			CONVEX_SELF_HOSTED_ADMIN_KEY: "secret",
		});
		expect(result.action).toBe("fail");
		expect(result.message).toContain('Invalid DEPLOY_CONVEX value "maybe"');
	});

	it("fails when DEPLOY_CONVEX=1 is missing the Convex URL", () => {
		const result = resolveConvexDeploy({
			DEPLOY_CONVEX: "1",
			CONVEX_SELF_HOSTED_ADMIN_KEY: "secret",
		});
		expect(result.action).toBe("fail");
		expect(result.message).toContain("CONVEX_SELF_HOSTED_URL");
	});

	it("fails when DEPLOY_CONVEX=1 is missing the admin key", () => {
		const result = resolveConvexDeploy({
			DEPLOY_CONVEX: "1",
			VITE_CONVEX_URL: "https://convex.example.com",
		});
		expect(result.action).toBe("fail");
		expect(result.message).toContain("CONVEX_SELF_HOSTED_ADMIN_KEY");
	});

	it("deploys when DEPLOY_CONVEX=true and credentials are present", () => {
		expect(
			resolveConvexDeploy({
				DEPLOY_CONVEX: "true",
				CONVEX_SELF_HOSTED_URL: "https://convex.internal",
				VITE_CONVEX_URL: "https://convex.example.com",
				CONVEX_SELF_HOSTED_ADMIN_KEY: "secret",
			}),
		).toEqual({
			action: "deploy",
			url: "https://convex.internal",
			adminKey: "secret",
		});
	});
});

describe("buildConvexDeployEnv", () => {
	it("sets trimmed self-hosted credentials and neutralizes conflicting Convex env vars", () => {
		const env = buildConvexDeployEnv(
			{
				NODE_ENV: "production",
				CONVEX_DEPLOYMENT: "dev:old-deployment",
				CONVEX_DEPLOY_KEY: "prod:cloud-key",
			},
			"https://convex.internal",
			"admin-key",
		);

		expect(env).toEqual({
			NODE_ENV: "production",
			CONVEX_SELF_HOSTED_URL: "https://convex.internal",
			CONVEX_SELF_HOSTED_ADMIN_KEY: "admin-key",
			CONVEX_DEPLOYMENT: "",
			CONVEX_DEPLOY_KEY: "",
		});
	});
});

describe("resolveConvexBin", () => {
	it("resolves the local convex CLI entrypoint inside dashboard node_modules", () => {
		const binPath = resolveConvexBin(dashboardRoot);
		expect(binPath.endsWith(path.join("convex", "bin", "main.js"))).toBe(true);
	});
});
