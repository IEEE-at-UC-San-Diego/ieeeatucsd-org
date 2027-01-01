import { ConvexError } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { hasAdminAccess } from "./permissions";
import { UserRoleAssignment } from "./userRoleAssignment";

type Invitation = Pick<
  Doc<"officerInvitations">,
  "email" | "role" | "invitedBy"
>;

export async function findInvitedUser(ctx: MutationCtx, email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  return await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
    .first();
}

/**
 * Judges the inviter as they are now. They may have lost the role since they
 * sent the invitation.
 */
export async function inviterCanGiveRole(
  ctx: MutationCtx,
  invitation: Invitation,
): Promise<boolean> {
  const inviter = await ctx.db
    .query("users")
    .withIndex("by_logtoId", (q) => q.eq("logtoId", invitation.invitedBy))
    .first();
  if (!inviter || inviter.status !== "active") return false;
  if (!hasAdminAccess(inviter.role)) return false;

  const target = await findInvitedUser(ctx, invitation.email);
  return (
    UserRoleAssignment.refusal({
      actor: inviter,
      role: invitation.role,
      target: target ?? undefined,
    }) === null
  );
}

export async function assertOfficerCanReissue(
  ctx: MutationCtx,
  officer: Doc<"users">,
  invitation: Invitation,
) {
  const target = await findInvitedUser(ctx, invitation.email);
  UserRoleAssignment.assertCanAssign({
    actor: officer,
    role: invitation.role,
    target: target ?? undefined,
  });
  if (!(await inviterCanGiveRole(ctx, invitation))) {
    throw new ConvexError(
      "The person who sent this invitation can't give this role. Send a new invitation instead.",
    );
  }
}
