import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const PUBLIC_CONVEX_BUILDERS = new Set(["query", "mutation", "action"]);

/**
 * Intentionally unauthenticated Convex endpoints.
 * Every other exported query/mutation/action MUST verify caller credentials
 * before touching ctx.db, ctx.storage, or ctx.runMutation/ctx.runQuery.
 */
const AUDITED_PUBLIC_CONVEX_FUNCTIONS: Record<string, string> = {
	"constitutions.ts:getPublished":
		"Publicly published constitution document lookup",
	"events.ts:listPublished":
		"Public event listing mapped through toPublicPublishedEvent (no internal/VCO fields)",
	"officerInvitations.ts:acceptPublic":
		"Public invitation acceptance flow authenticated by unguessable invitation id + matching email",
	"officerInvitations.ts:declinePublic":
		"Public invitation decline flow authenticated by unguessable invitation id",
	"officerInvitations.ts:getPublic":
		"Public invitation lookup returning only publicInvitationFields",
	"organizationSettings.ts:getPublicOnboardingEmailConfig":
		"Public onboarding email config used by the unauthenticated accept-invitation flow",
};

const RECOGNIZED_AUTH_GATES = new Set([
	"getCurrentUser",
	"requireCurrentUser",
	"requireOfficerAccess",
	"requireAdminAccess",
	"requireVcoViewAccess",
	"requireAdmin",
	"requireResumeDatabaseAccess",
	"requireSponsor",
	"requireOwnerOrAdmin",
	"assertServerWriter",
	"assertInvitationServerWriter",
	"UserAuth.getByLogtoId",
	"UserAuth.upsertFromAuth",
	"GoogleCalendarAccess.requireAdmin",
]);

type SourceEntry = {
	relPath: string;
	content: string;
};

type AuthBoundaryViolation = {
	id: string;
	kind: string;
	reason: string;
};

function getPropertyName(name: ts.PropertyName): string | null {
	if (ts.isIdentifier(name) || ts.isStringLiteral(name)) {
		return name.text;
	}
	return null;
}

function getCalleeName(expression: ts.LeftHandSideExpression): string | null {
	if (ts.isIdentifier(expression)) {
		return expression.text;
	}
	if (
		ts.isPropertyAccessExpression(expression) &&
		ts.isIdentifier(expression.expression)
	) {
		return `${expression.expression.text}.${expression.name.text}`;
	}
	return null;
}

function isSensitiveCtxAccess(node: ts.Node): boolean {
	if (!ts.isPropertyAccessExpression(node)) return false;
	const target = node.expression;
	if (!ts.isPropertyAccessExpression(target)) return false;
	if (!ts.isIdentifier(target.expression) || target.expression.text !== "ctx") {
		return false;
	}
	const domain = target.name.text;
	if (domain === "db" || domain === "storage") return true;
	return false;
}

function isSensitiveCtxRunCall(node: ts.Node): boolean {
	if (!ts.isCallExpression(node)) return false;
	if (!ts.isPropertyAccessExpression(node.expression)) return false;
	const { expression, name } = node.expression;
	if (!ts.isIdentifier(expression) || expression.text !== "ctx") return false;
	return name.text === "runMutation" || name.text === "runQuery";
}

function extractArgKeys(configObject: ts.ObjectLiteralExpression): Set<string> {
	const keys = new Set<string>();
	for (const prop of configObject.properties) {
		if (!ts.isPropertyAssignment(prop)) continue;
		if (getPropertyName(prop.name) !== "args") continue;
		if (!ts.isObjectLiteralExpression(prop.initializer)) continue;
		for (const argProp of prop.initializer.properties) {
			if (
				(ts.isPropertyAssignment(argProp) ||
					ts.isShorthandPropertyAssignment(argProp)) &&
				argProp.name
			) {
				const key = getPropertyName(argProp.name);
				if (key) keys.add(key);
			}
		}
	}
	return keys;
}

function extractHandlerNode(
	configObject: ts.ObjectLiteralExpression,
): ts.Node | null {
	for (const prop of configObject.properties) {
		if (ts.isPropertyAssignment(prop)) {
			if (getPropertyName(prop.name) === "handler") {
				return prop.initializer;
			}
		} else if (ts.isMethodDeclaration(prop)) {
			if (getPropertyName(prop.name) === "handler") {
				return prop.body ?? null;
			}
		}
	}
	return null;
}

function hasValidAuthArgs(id: string, argKeys: Set<string>): boolean {
	if (argKeys.has("logtoId") && argKeys.has("authToken")) return true;
	if (argKeys.has("serverSecret")) return true;
	if (id === "userAuth.ts:upsertFromAuth" && argKeys.has("authToken")) {
		return true;
	}
	return false;
}

function findAuthAndSideEffectPositions(handlerNode: ts.Node): {
	firstAuthGatePos: number | null;
	firstSensitiveAccessPos: number | null;
} {
	let firstAuthGatePos: number | null = null;
	let firstSensitiveAccessPos: number | null = null;

	function visit(node: ts.Node) {
		if (ts.isCallExpression(node)) {
			const callee = getCalleeName(node.expression);
			if (callee && RECOGNIZED_AUTH_GATES.has(callee)) {
				const pos = node.getStart();
				if (firstAuthGatePos === null || pos < firstAuthGatePos) {
					firstAuthGatePos = pos;
				}
			}
			if (isSensitiveCtxRunCall(node)) {
				const pos = node.getStart();
				if (firstSensitiveAccessPos === null || pos < firstSensitiveAccessPos) {
					firstSensitiveAccessPos = pos;
				}
			}
		} else if (isSensitiveCtxAccess(node)) {
			const pos = node.getStart();
			if (firstSensitiveAccessPos === null || pos < firstSensitiveAccessPos) {
				firstSensitiveAccessPos = pos;
			}
		}
		ts.forEachChild(node, visit);
	}

	visit(handlerNode);
	return { firstAuthGatePos, firstSensitiveAccessPos };
}

export function auditConvexSources(
	sources: SourceEntry[],
	publicAllowlist: Record<string, string> = AUDITED_PUBLIC_CONVEX_FUNCTIONS,
): {
	violations: AuthBoundaryViolation[];
	staleAllowlistEntries: string[];
} {
	const violations: AuthBoundaryViolation[] = [];
	const seenPublicFunctions = new Set<string>();

	for (const { relPath, content } of sources) {
		const sourceFile = ts.createSourceFile(
			relPath,
			content,
			ts.ScriptTarget.Latest,
			true,
		);

		for (const statement of sourceFile.statements) {
			if (!ts.isVariableStatement(statement)) continue;
			const isExported = statement.modifiers?.some(
				(modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
			);
			if (!isExported) continue;

			for (const decl of statement.declarationList.declarations) {
				if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
				if (!ts.isCallExpression(decl.initializer)) continue;
				if (!ts.isIdentifier(decl.initializer.expression)) continue;

				const kind = decl.initializer.expression.text;
				if (!PUBLIC_CONVEX_BUILDERS.has(kind)) continue;

				const id = `${relPath}:${decl.name.text}`;
				if (id in publicAllowlist) {
					seenPublicFunctions.add(id);
					continue;
				}

				const configArg = decl.initializer.arguments[0];
				if (!configArg || !ts.isObjectLiteralExpression(configArg)) {
					violations.push({
						id,
						kind,
						reason:
							"Exported Convex function must pass an inline config object with auth args and an auth gate.",
					});
					continue;
				}

				const argKeys = extractArgKeys(configArg);
				if (!hasValidAuthArgs(id, argKeys)) {
					violations.push({
						id,
						kind,
						reason:
							"Missing auth credentials in args. Add logtoId + authToken (or serverSecret), convert to internalQuery/internalMutation/internalAction, or document it in AUDITED_PUBLIC_CONVEX_FUNCTIONS.",
					});
					continue;
				}

				const handlerNode = extractHandlerNode(configArg);
				if (!handlerNode) {
					violations.push({
						id,
						kind,
						reason: "Missing handler implementation to verify auth boundary.",
					});
					continue;
				}

				const { firstAuthGatePos, firstSensitiveAccessPos } =
					findAuthAndSideEffectPositions(handlerNode);
				if (firstAuthGatePos === null) {
					violations.push({
						id,
						kind,
						reason:
							"Handler does not invoke a recognized auth guard (requireCurrentUser/requireOfficerAccess/requireAdminAccess/assertServerWriter) before running.",
					});
					continue;
				}

				if (
					firstSensitiveAccessPos !== null &&
					firstSensitiveAccessPos < firstAuthGatePos
				) {
					violations.push({
						id,
						kind,
						reason:
							"Handler accesses ctx.db/ctx.storage/ctx.run* before invoking its auth guard. Move the auth check to the top of the handler.",
					});
				}
			}
		}
	}

	const staleAllowlistEntries = Object.keys(publicAllowlist).filter(
		(id) => !seenPublicFunctions.has(id),
	);

	return { violations, staleAllowlistEntries };
}

function collectConvexSources(
	rootDir: string,
	currentDir = rootDir,
): SourceEntry[] {
	const entries: SourceEntry[] = [];
	for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
		if (entry.name === "_generated") continue;
		const fullPath = path.join(currentDir, entry.name);
		if (entry.isDirectory()) {
			entries.push(...collectConvexSources(rootDir, fullPath));
			continue;
		}
		if (
			!entry.name.endsWith(".ts") ||
			entry.name.endsWith(".test.ts") ||
			entry.name.endsWith(".d.ts")
		) {
			continue;
		}
		entries.push({
			relPath: path.relative(rootDir, fullPath).replaceAll(path.sep, "/"),
			content: readFileSync(fullPath, "utf8"),
		});
	}
	return entries;
}

const CONVEX_DIR = fileURLToPath(new URL("../../convex", import.meta.url));

describe("Convex auth boundary audit", () => {
	it("requires every exported public query, mutation, and action to enforce auth or be explicitly allowlisted", () => {
		const sources = collectConvexSources(CONVEX_DIR);
		const { violations, staleAllowlistEntries } = auditConvexSources(sources);

		expect(violations).toEqual([]);
		expect(staleAllowlistEntries).toEqual([]);
	});

	it("catches unauthenticated queries, mutations, and late auth checks", () => {
		const synthetic: SourceEntry[] = [
			{
				relPath: "leaky.ts",
				content: `
          import { mutation, query } from "./_generated/server";
          import { v } from "convex/values";
          import { requireOfficerAccess } from "./permissions";

          export const readSecret = query({
            args: { id: v.id("constitutions") },
            handler: async (ctx, args) => ctx.db.get(args.id),
          });

          export const writeUnauthed = mutation({
            args: { email: v.string() },
            handler: async (ctx, args) => ctx.db.insert("googleGroupAssignments", args),
          });

          export const declaredArgsWithoutGuard = query({
            args: { logtoId: v.string(), authToken: v.string() },
            handler: async (ctx) => ctx.db.query("users").collect(),
          });

          export const lateGuard = query({
            args: { logtoId: v.string(), authToken: v.string(), id: v.id("constitutions") },
            handler: async (ctx, args) => {
              const doc = await ctx.db.get(args.id);
              await requireOfficerAccess(ctx, args.logtoId, args.authToken);
              return doc;
            },
          });
        `,
			},
		];

		const { violations } = auditConvexSources(synthetic, {});
		expect(violations.map((v) => v.id)).toEqual([
			"leaky.ts:readSecret",
			"leaky.ts:writeUnauthed",
			"leaky.ts:declaredArgsWithoutGuard",
			"leaky.ts:lateGuard",
		]);
		expect(violations[0]?.reason).toMatch(/Missing auth credentials/);
		expect(violations[2]?.reason).toMatch(/recognized auth guard/);
		expect(violations[3]?.reason).toMatch(/before invoking its auth guard/);
	});
});
