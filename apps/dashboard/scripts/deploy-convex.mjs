import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TRUTHY = new Set(["1", "true", "yes", "on"]);
const FALSY = new Set(["0", "false", "no", "off"]);
const require = createRequire(import.meta.url);

/**
 * Decide whether this dashboard container start should push Convex functions.
 *
 * The dashboard entrypoint runs this on every container start so cached image
 * rebuilds and Dokploy rollbacks always push the Convex source that shipped in
 * that image:
 * - DEPLOY_CONVEX=0/false/no/off: skip (even if credentials are present).
 * - DEPLOY_CONVEX=1/true/yes/on: require URL + admin key and deploy.
 * - DEPLOY_CONVEX unset/empty: auto-deploy whenever CONVEX_SELF_HOSTED_ADMIN_KEY
 *   is set (requiring a Convex URL), and skip when no admin key is configured.
 *
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ action: "skip"; message: string } | { action: "fail"; message: string } | { action: "deploy"; url: string; adminKey: string }}
 */
export function resolveConvexDeploy(env) {
	const rawFlag = (env.DEPLOY_CONVEX ?? "").trim();
	const flag = rawFlag.toLowerCase();

	if (FALSY.has(flag)) {
		return {
			action: "skip",
			message: "Skipping Convex deploy (DEPLOY_CONVEX is disabled).",
		};
	}

	if (flag && !TRUTHY.has(flag)) {
		return {
			action: "fail",
			message: `Invalid DEPLOY_CONVEX value "${rawFlag}". Use 1/true/yes/on to require deploy, 0/false/no/off to skip, or leave unset to auto-deploy when credentials are present.`,
		};
	}

	const url = (
		env.CONVEX_SELF_HOSTED_URL ||
		env.VITE_CONVEX_URL ||
		""
	).trim();
	const adminKey = (env.CONVEX_SELF_HOSTED_ADMIN_KEY || "").trim();

	if (TRUTHY.has(flag)) {
		if (!url) {
			return {
				action: "fail",
				message:
					"DEPLOY_CONVEX is set, but CONVEX_SELF_HOSTED_URL (or VITE_CONVEX_URL) is missing.",
			};
		}

		if (!adminKey) {
			return {
				action: "fail",
				message:
					"DEPLOY_CONVEX is set, but CONVEX_SELF_HOSTED_ADMIN_KEY is missing.",
			};
		}

		return { action: "deploy", url, adminKey };
	}

	if (!adminKey) {
		return {
			action: "skip",
			message:
				"Skipping Convex deploy (CONVEX_SELF_HOSTED_ADMIN_KEY is unset). Set CONVEX_SELF_HOSTED_ADMIN_KEY and CONVEX_SELF_HOSTED_URL (or VITE_CONVEX_URL) to deploy automatically.",
		};
	}

	if (!url) {
		return {
			action: "fail",
			message:
				"CONVEX_SELF_HOSTED_ADMIN_KEY is set, but CONVEX_SELF_HOSTED_URL (or VITE_CONVEX_URL) is missing. Set a Convex URL or set DEPLOY_CONVEX=0 to skip.",
		};
	}

	return { action: "deploy", url, adminKey };
}

/**
 * Resolve the installed Convex CLI entrypoint directly so runtime containers
 * do not depend on pnpm or Corepack caches.
 *
 * @param {string} dashboardRoot
 */
export function resolveConvexBin(dashboardRoot) {
	const convexPkgDir = path.dirname(
		require.resolve("convex/package.json", { paths: [dashboardRoot] }),
	);
	return path.join(convexPkgDir, "bin", "main.js");
}

/**
 * Build the child process environment for a self-hosted Convex deploy.
 * Clears CONVEX_DEPLOYMENT and CONVEX_DEPLOY_KEY (with empty strings so
 * Convex's dotenv loader does not repopulate them from any .env file).
 *
 * @param {NodeJS.ProcessEnv} env
 * @param {string} url
 * @param {string} adminKey
 */
export function buildConvexDeployEnv(env, url, adminKey) {
	return {
		...env,
		CONVEX_SELF_HOSTED_URL: url,
		CONVEX_SELF_HOSTED_ADMIN_KEY: adminKey,
		CONVEX_DEPLOYMENT: "",
		CONVEX_DEPLOY_KEY: "",
	};
}

function isDirectRun() {
	const entry = process.argv[1];
	if (!entry) {
		return false;
	}
	return fileURLToPath(import.meta.url) === path.resolve(entry);
}

function runConvexDeploy(url, adminKey, env) {
	const dashboardRoot = path.dirname(
		path.dirname(fileURLToPath(import.meta.url)),
	);
	const convexBin = resolveConvexBin(dashboardRoot);
	console.log(`Deploying Convex functions and schema to ${url}`);

	const spawned = spawnSync(
		process.execPath,
		[convexBin, "deploy", "-y", "--typecheck", "disable", "--codegen", "disable"],
		{
			cwd: dashboardRoot,
			stdio: "inherit",
			env: buildConvexDeployEnv(env, url, adminKey),
		},
	);

	if (spawned.error) {
		console.error(spawned.error);
		return 1;
	}

	return spawned.status ?? 1;
}

export function main(env = process.env) {
	const result = resolveConvexDeploy(env);
	if (result.action === "skip") {
		console.log(result.message);
		return 0;
	}
	if (result.action === "fail") {
		console.error(result.message);
		return 1;
	}
	return runConvexDeploy(result.url, result.adminKey, env);
}

if (isDirectRun()) {
	process.exit(main());
}
