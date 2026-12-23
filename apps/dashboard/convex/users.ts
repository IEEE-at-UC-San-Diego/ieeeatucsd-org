import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import {
  requireCurrentUser,
  requireAdminAccess,
  requireResumeDatabaseAccess,
  getCurrentUser,
} from "./permissions";
import {
  deleteResumeStorage,
  validateAndBuildResume,
} from "./resume";
import { UserAuth } from "./userAuth";
import {
  UserRoleAssignment,
  assignableUserRoleValidator,
} from "./userRoleAssignment";
import { transitionAccountStatus } from "./accountStatusTransition";
import { serverPolicyAcceptance } from "./legalVersions";

const FISCAL_YEAR_START_MONTH = 6; // July
const FISCAL_MONTH_LABELS = [
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
];

function getFiscalYearStartYear(timestamp: number) {
  const date = new Date(timestamp);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  return month >= FISCAL_YEAR_START_MONTH ? year : year - 1;
}

function getFiscalYearRange(startYear: number) {
  return {
    start: Date.UTC(startYear, FISCAL_YEAR_START_MONTH, 1),
    end: Date.UTC(startYear + 1, FISCAL_YEAR_START_MONTH, 1),
  };
}

function toPercentChange(currentValue: number, previousValue: number) {
  if (previousValue === 0) {
    return null;
  }
  return ((currentValue - previousValue) / previousValue) * 100;
}

export function removeUndefinedFields<T extends Record<string, unknown>>(data: T) {
  const cleanedData: Partial<T> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      cleanedData[key as keyof T] = value as T[keyof T];
    }
  }
  return cleanedData;
}

// Internal helper for profile mutations that receive auth context from the client.
export function buildSelfProfilePatch<
  T extends {
    logtoId: unknown;
    authToken: unknown;
    syncPublicProfile?: unknown;
  } & Record<string, unknown>,
>(args: T) {
  const { logtoId, authToken, syncPublicProfile, ...rest } = args;
  void logtoId;
  void authToken;
  void syncPublicProfile;
  return removeUndefinedFields(rest);
}

// Internal helper for admin profile mutations that receive auth context from the client.
export function buildAdminProfilePatch<
  T extends {
    logtoId: unknown;
    authToken: unknown;
    userId: unknown;
  } & Record<string, unknown>,
>(args: T) {
  const { logtoId, authToken, userId, ...rest } = args;
  void logtoId;
  void authToken;
  void userId;
  return removeUndefinedFields(rest);
}

export const getMe = query({
  args: { logtoId: v.string(), authToken: v.string() },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx, args.logtoId, args.authToken);
    if (!user) return null;

    const resumeUrl = user.resume
      ? ((await ctx.storage.getUrl(user.resume.storageId)) ?? undefined)
      : undefined;

    return { ...user, resumeUrl };
  },
});

export const getByLogtoId = query({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    targetLogtoId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await UserAuth.getByLogtoId(ctx, args);
  },
});

export const getByEmailForAdmin = query({
  args: { logtoId: v.string(),
    authToken: v.string(), email: v.string() },
  handler: async (ctx, args) => {
    await requireAdminAccess(ctx, args.logtoId, args.authToken);
    return await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
  },
});

export const getByIdForAdmin = query({
  args: { logtoId: v.string(),
    authToken: v.string(), userId: v.id("users") },
  handler: async (ctx, args) => {
    await requireAdminAccess(ctx, args.logtoId, args.authToken);
    return await ctx.db.get(args.userId);
  },
});

export const completeOnboarding = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    pid: v.string(),
    major: v.string(),
    graduationYear: v.number(),
    memberId: v.optional(v.string()),
    zelleInformation: v.optional(v.string()),
    resumeStorageId: v.optional(v.id("_storage")),
    resumeFileName: v.optional(v.string()),
    tosVersion: v.string(),
    privacyPolicyVersion: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx, args.logtoId, args.authToken);
    const now = Date.now();

    let resume;
    if (args.resumeStorageId) {
      resume = await validateAndBuildResume(
        ctx,
        args.resumeStorageId,
        args.resumeFileName ?? "resume.pdf",
      );
    }

    const policyAcceptance = serverPolicyAcceptance(now);
    await ctx.db.patch(user._id, {
      pid: args.pid,
      major: args.major,
      graduationYear: args.graduationYear,
      signedUp: true,
      joinDate: now,
      ...policyAcceptance,
      ...(args.memberId && { memberId: args.memberId }),
      ...(args.zelleInformation && { zelleInformation: args.zelleInformation }),
      ...(resume && { resume }),
    });

    // Create/update public profile
    const existingProfile = await ctx.db
      .query("publicProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", user._id))
      .first();

    const profileData = {
      userId: user._id,
      name: user.name,
      major: args.major,
      points: user.points || 0,
      eventsAttended: user.eventsAttended || 0,
      position: user.position || user.role,
      graduationYear: args.graduationYear,
      joinDate: now,
    };

    if (existingProfile) {
      await ctx.db.patch(existingProfile._id, profileData);
    } else {
      await ctx.db.insert("publicProfiles", profileData);
    }

    return user._id;
  },
});

export const updateProfile = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    name: v.optional(v.string()),
    major: v.optional(v.string()),
    graduationYear: v.optional(v.number()),
    memberId: v.optional(v.string()),
    zelleInformation: v.optional(v.string()),
    avatar: v.optional(v.string()),
    pid: v.optional(v.string()),
    emailVisibility: v.optional(v.boolean()),
    notificationPreferences: v.optional(v.any()),
    displayPreferences: v.optional(v.any()),
    accessibilitySettings: v.optional(v.any()),
    aiFeaturesEnabled: v.optional(v.boolean()),
    syncPublicProfile: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx, args.logtoId, args.authToken);
    const { syncPublicProfile = true } = args;
    const sanitizedUpdates = buildSelfProfilePatch(args);
    const updateData = {
      ...sanitizedUpdates,
      lastUpdated: Date.now(),
    };

    await ctx.db.patch(user._id, updateData);

    // Sync public profile if requested and name/major/graduationYear changed
    if (syncPublicProfile) {
      const existingProfile = await ctx.db
        .query("publicProfiles")
        .withIndex("by_userId", (q) => q.eq("userId", user._id))
        .first();

      const newName = typeof updateData.name === "string" ? updateData.name : user.name;
      const newMajor =
        typeof updateData.major === "string" ? updateData.major : user.major;
      const newGraduationYear =
        typeof updateData.graduationYear === "number"
          ? updateData.graduationYear
          : user.graduationYear;

      const profileData = {
        name: newName,
        major: newMajor,
        points: user.points || 0,
        eventsAttended: user.eventsAttended || 0,
        position: user.position || user.role,
        graduationYear: newGraduationYear,
        joinDate: user.joinDate || user._creationTime,
      };

      if (existingProfile) {
        await ctx.db.patch(existingProfile._id, profileData);
      } else {
        await ctx.db.insert("publicProfiles", {
          ...profileData,
          userId: user._id,
        });
      }
    }

    return user._id;
  },
});

export const setIEEEEmail = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    ieeeEmail: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx, args.logtoId, args.authToken);
    await ctx.db.patch(user._id, {
      hasIEEEEmail: true,
      ieeeEmail: args.ieeeEmail,
      ieeeEmailCreatedAt: Date.now(),
      lastUpdated: Date.now(),
    });
    return user._id;
  },
});

export const acceptPolicyUpdate = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    tosVersion: v.string(),
    privacyPolicyVersion: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx, args.logtoId, args.authToken);
    const now = Date.now();

    await ctx.db.patch(user._id, serverPolicyAcceptance(now));

    return user._id;
  },
});

export const generateResumeUploadUrl = mutation({
  args: { logtoId: v.string(), authToken: v.string() },
  handler: async (ctx, args) => {
    await requireCurrentUser(ctx, args.logtoId, args.authToken);
    return await ctx.storage.generateUploadUrl();
  },
});

export const setResume = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    storageId: v.id("_storage"),
    fileName: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx, args.logtoId, args.authToken);
    const resume = await validateAndBuildResume(
      ctx,
      args.storageId,
      args.fileName,
    );

    if (user.resume?.storageId) {
      await deleteResumeStorage(ctx, user.resume.storageId);
    }

    await ctx.db.patch(user._id, { resume, lastUpdated: Date.now() });
    return user._id;
  },
});

export const deleteResume = mutation({
  args: { logtoId: v.string(), authToken: v.string() },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx, args.logtoId, args.authToken);

    if (user.resume?.storageId) {
      await deleteResumeStorage(ctx, user.resume.storageId);
    }

    await ctx.db.patch(user._id, { resume: undefined, lastUpdated: Date.now() });
    return user._id;
  },
});

export const listResumes = query({
  args: { logtoId: v.string(), authToken: v.string() },
  handler: async (ctx, args) => {
    await requireResumeDatabaseAccess(ctx, args.logtoId, args.authToken);

    const users = await ctx.db.query("users").collect();
    const usersWithResumes = users.filter((u) => u.resume);

    return Promise.all(
      usersWithResumes.map(async (u) => ({
        id: u._id,
        name: u.name,
        email: u.email,
        major: u.major,
        graduationYear: u.graduationYear,
        role: u.role,
        position: u.position,
        resume: (await ctx.storage.getUrl(u.resume!.storageId)) ?? undefined,
        fileName: u.resume!.fileName,
      })),
    );
  },
});

export const list = query({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    paginationOpts: v.optional(v.object({
      cursor: v.optional(v.string()),
      numItems: v.optional(v.number()),
    })),
  },
  handler: async (ctx, args) => {
    await requireAdminAccess(ctx, args.logtoId, args.authToken);
    const users = await ctx.db.query("users").collect();
    const start = Math.max(
      0,
      Number.parseInt(args.paginationOpts?.cursor ?? "0", 10) || 0,
    );
    const count = Math.max(
      1,
      args.paginationOpts?.numItems ?? users.length,
    );
    return users.slice(start, start + count);
  },
});

export const updateRole = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    userId: v.id("users"),
    role: assignableUserRoleValidator,
    position: v.optional(v.string()),
    team: v.optional(
      v.union(
        v.literal("Internal"),
        v.literal("Events"),
        v.literal("Projects"),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminAccess(ctx, args.logtoId, args.authToken);

    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) throw new Error("Target user not found");

    UserRoleAssignment.assertCanAssign({
      actor: admin,
      role: args.role,
      target: targetUser,
    });

    await ctx.db.patch(args.userId, {
      role: args.role,
      ...(args.position !== undefined && { position: args.position }),
      ...(args.team !== undefined && { team: args.team }),
      lastUpdated: Date.now(),
      lastUpdatedBy: admin.logtoId,
    });

    return args.userId;
  },
});

export const createPlaceholder = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    email: v.string(),
    name: v.string(),
    role: assignableUserRoleValidator,
    position: v.optional(v.string()),
    team: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminAccess(ctx, args.logtoId, args.authToken);
    UserRoleAssignment.assertCanAssign({
      actor: admin,
      role: args.role,
    });
    const normalizedEmail = args.email.trim().toLowerCase();
    const now = Date.now();

    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
      .first();

    if (existingUser) {
      return existingUser._id;
    }

    return await ctx.db.insert("users", {
      email: normalizedEmail,
      emailVisibility: true,
      verified: true,
      name: args.name,
      role: args.role,
      position: args.position,
      team: args.team as any,
      status: "active",
      signedUp: false,
      requestedEmail: false,
      joinDate: now,
      invitedBy: admin.logtoId ?? admin.authUserId ?? "",
      lastUpdated: now,
      lastUpdatedBy: admin.logtoId ?? admin.authUserId ?? "",
      notificationPreferences: {},
      displayPreferences: {},
      accessibilitySettings: {},
      eventsAttended: 0,
      points: 0,
    });
  },
});

export const updateStatus = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    userId: v.id("users"),
    status: v.union(
      v.literal("active"),
      v.literal("inactive"),
      v.literal("suspended"),
    ),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminAccess(ctx, args.logtoId, args.authToken);
    const existing = await ctx.db.get(args.userId);
    if (!existing) throw new Error("User not found");
    const nextStatus = transitionAccountStatus(existing.status, args.status);

    await ctx.db.patch(args.userId, {
      status: nextStatus,
      lastUpdated: Date.now(),
      lastUpdatedBy: admin.logtoId,
    });

    return args.userId;
  },
});

export const updateProfileForAdmin = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    userId: v.id("users"),
    name: v.optional(v.string()),
    major: v.optional(v.string()),
    graduationYear: v.optional(v.number()),
    memberId: v.optional(v.string()),
    pid: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminAccess(ctx, args.logtoId, args.authToken);
    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) throw new Error("Target user not found");

    const sanitizedUpdates = buildAdminProfilePatch(args);
    const updateData = {
      ...sanitizedUpdates,
      lastUpdated: Date.now(),
      lastUpdatedBy: admin.logtoId,
    };

    await ctx.db.patch(args.userId, updateData);

    const existingProfile = await ctx.db
      .query("publicProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", args.userId))
      .first();

    const nextName =
      typeof updateData.name === "string" ? updateData.name : targetUser.name;
    const nextMajor =
      typeof updateData.major === "string" ? updateData.major : targetUser.major;
    const nextGraduationYear =
      typeof updateData.graduationYear === "number"
        ? updateData.graduationYear
        : targetUser.graduationYear;

    const profileData = {
      name: nextName,
      major: nextMajor,
      points: targetUser.points || 0,
      eventsAttended: targetUser.eventsAttended || 0,
      position: targetUser.position || targetUser.role,
      graduationYear: nextGraduationYear,
      joinDate: targetUser.joinDate || targetUser._creationTime,
    };

    if (existingProfile) {
      await ctx.db.patch(existingProfile._id, profileData);
    } else {
      await ctx.db.insert("publicProfiles", {
        ...profileData,
        userId: args.userId,
      });
    }

    return args.userId;
  },
});

export const deleteUser = mutation({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminAccess(ctx, args.logtoId, args.authToken);
    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) {
      throw new Error("Target user not found");
    }

    if (targetUser._id === admin._id) {
      throw new Error("You cannot delete your own account");
    }

    if (
      admin.role === "Executive Officer" &&
      targetUser.role === "Administrator"
    ) {
      throw new Error("Executive Officers cannot delete Administrator accounts");
    }

    // Delete the user's public profile if it exists
    const publicProfile = await ctx.db
      .query("publicProfiles")
      .withIndex("by_userId", (q) => q.eq("userId", args.userId))
      .first();

    if (publicProfile) {
      await ctx.db.delete(publicProfile._id);
    }

    // Delete the user
    await ctx.db.delete(args.userId);

    return { success: true, deletedUserId: args.userId };
  },
});

export const getOverviewData = query({
  args: { logtoId: v.string(), authToken: v.string() },
  handler: async (ctx, args) => {
    const user = await requireCurrentUser(ctx, args.logtoId, args.authToken);
    const userId = user.logtoId ?? user.authUserId ?? "";

    // Get user's attended events
    const attendees = await ctx.db
      .query("attendees")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();

    // Build points history
    const sortedAttendees = [...attendees].sort((a, b) => a.timeCheckedIn - b.timeCheckedIn);
    let cumulative = 0;
    const pointsHistory = sortedAttendees.map((a) => {
      cumulative += a.pointsEarned;
      return { date: a.timeCheckedIn, points: a.pointsEarned, cumulative };
    });

    // Get user's reimbursements
    const reimbursements = await ctx.db
      .query("reimbursements")
      .withIndex("by_submittedBy", (q) => q.eq("submittedBy", userId))
      .collect();

    // Stable sort keeps events first on ties and preserves each query's order.
    const recent = [
      ...attendees.map((attendee) => ({
        date: attendee.timeCheckedIn,
        attendee,
      })),
      ...reimbursements.map((reimbursement) => ({
        date: reimbursement._creationTime,
        reimbursement,
      })),
    ]
      .sort((a, b) => b.date - a.date)
      .slice(0, 10);

    const recentActivity = await Promise.all(
      recent.map(async (activity) => {
        if ("attendee" in activity) {
          const { attendee, date } = activity;
          const event = await ctx.db.get(attendee.eventId);
          return {
            type: "event",
            title: "Attended Event",
            description: event?.eventName || "Event",
            date,
            points: attendee.pointsEarned,
          };
        }

        const { reimbursement, date } = activity;
        const { status, title } = reimbursement;
        return {
          type: "reimbursement",
          title: `Reimbursement ${status === "approved" ? "Approved" : status === "paid" ? "Paid" : "Submitted"}`,
          description: title,
          date,
        };
      }),
    );

    const allUsers = await ctx.db.query("users").collect();
    const userPoints = user.points || 0;
    let totalMembers = 0;
    let ahead = 0;
    let found = false;
    for (const member of allUsers) {
      if (!member.signedUp || member.status !== "active") continue;
      totalMembers++;
      if (member._id === user._id) found = true;

      // Equal scores only outrank the user if they came first in query order.
      const points = member.points || 0;
      if (points > userPoints || (!found && points === userPoints)) ahead++;
    }
    const rank = found ? ahead + 1 : 0;

    return {
      user: {
        name: user.name,
        points: userPoints,
        eventsAttended: user.eventsAttended || 0,
        role: user.role,
        joinDate: user.joinDate,
        signedUp: user.signedUp,
      },
      rank,
      totalMembers,
      pointsHistory,
      recentActivity,
      reimbursementStats: {
        submitted: reimbursements.length,
        approved: reimbursements.filter((r) => r.status === "approved" || r.status === "paid").length,
      },
    };
  },
});

export const getLeaderboard = query({
  args: { logtoId: v.string(), authToken: v.string() },
  handler: async (ctx, args) => {
    await requireCurrentUser(ctx, args.logtoId, args.authToken);
    const users = await ctx.db.query("users").collect();
    return users
      .filter((u) => u.signedUp && u.status === "active")
      .map((u) => ({
        _id: u._id,
        name: u.name,
        points: u.points || 0,
        eventsAttended: u.eventsAttended || 0,
        major: u.major,
        graduationYear: u.graduationYear,
        avatar: u.avatar,
      }))
      .sort((a, b) => b.points - a.points);
  },
});

export const getExecutiveAnalytics = query({
  args: {
    logtoId: v.string(),
    authToken: v.string(),
    fiscalYearStart: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminAccess(ctx, args.logtoId, args.authToken);

    const [events, attendees, users] = await Promise.all([
      ctx.db.query("events").collect(),
      ctx.db.query("attendees").collect(),
      ctx.db.query("users").collect(),
    ]);

    // Track bounds without copying every timestamp or spreading them as arguments.
    let earliest = Infinity;
    let latest = -Infinity;
    function includeTimestamp(timestamp: number) {
      if (!Number.isFinite(timestamp)) return;
      earliest = Math.min(earliest, timestamp);
      latest = Math.max(latest, timestamp);
    }
    for (const event of events) includeTimestamp(event.startDate);
    for (const attendee of attendees) includeTimestamp(attendee.timeCheckedIn);
    for (const user of users) includeTimestamp(user.joinDate);
    if (earliest === Infinity) includeTimestamp(Date.now());

    const earliestFiscalYear = getFiscalYearStartYear(earliest);
    const latestFiscalYear = getFiscalYearStartYear(latest);

    const fiscalYears: number[] = [];
    for (let year = latestFiscalYear; year >= earliestFiscalYear; year -= 1) {
      fiscalYears.push(year);
    }

    const selectedFiscalYear =
      args.fiscalYearStart !== undefined &&
      fiscalYears.includes(args.fiscalYearStart)
        ? args.fiscalYearStart
        : fiscalYears[0];

    const currentRange = getFiscalYearRange(selectedFiscalYear);
    const previousRange = getFiscalYearRange(selectedFiscalYear - 1);

    const publishedEvents = events.filter((event) => event.published);

    const eventsInRange = publishedEvents.filter(
      (event) =>
        event.startDate >= currentRange.start && event.startDate < currentRange.end,
    );
    const previousEvents = publishedEvents.filter(
      (event) =>
        event.startDate >= previousRange.start &&
        event.startDate < previousRange.end,
    );

    const months = FISCAL_MONTH_LABELS.map((month) => ({
      month,
      eventsHosted: 0,
      attendees: 0,
      userIds: new Set<string>(),
    }));
    // A check-in belongs to the event's UTC start month, even across midnight.
    type Event = (typeof eventsInRange)[number];
    const eventStats = new Map<
      Event["_id"],
      { event: Event; month: (typeof months)[number]; attendees: number }
    >();
    for (const event of eventsInRange) {
      const calendarMonth = new Date(event.startDate).getUTCMonth();
      const month = months[(calendarMonth - FISCAL_YEAR_START_MONTH + 12) % 12];
      month.eventsHosted++;
      eventStats.set(event._id, { event, month, attendees: 0 });
    }

    const previousEventIds = new Set(previousEvents.map((event) => event._id));
    const attendeeIds = new Set<string>();
    let totalAttendees = 0;
    let previousTotalAttendees = 0;
    for (const { eventId, userId } of attendees) {
      const stats = eventStats.get(eventId);
      if (stats) {
        stats.attendees++;
        stats.month.attendees++;
        stats.month.userIds.add(userId);
        totalAttendees++;
        attendeeIds.add(userId);
      } else if (previousEventIds.has(eventId)) {
        previousTotalAttendees++;
      }
    }

    const activeUsers = users.filter(
      (user) => user.signedUp && user.status === "active",
    );
    const newUsersInRange = activeUsers.filter(
      (user) =>
        user.joinDate >= currentRange.start && user.joinDate < currentRange.end,
    );
    const newUsersPreviousRange = activeUsers.filter(
      (user) =>
        user.joinDate >= previousRange.start && user.joinDate < previousRange.end,
    );

    const uniqueAttendees = attendeeIds.size;
    const monthlyTrend = months.map(({ month, eventsHosted, attendees, userIds }) => ({
      month,
      eventsHosted,
      attendees,
      uniqueAttendees: userIds.size,
    }));

    const eventTypeBreakdown = [
      { key: "technical", label: "Technical" },
      { key: "professional", label: "Professional" },
      { key: "social", label: "Social" },
      { key: "projects", label: "Projects" },
      { key: "outreach", label: "Outreach" },
      { key: "other", label: "Other" },
    ].map(({ key, label }) => ({
      type: key,
      label,
      value: eventsInRange.filter((event) => event.eventType === key).length,
    }));

    const topEvents = Array.from(eventStats.values(), ({ event, attendees }) => ({
      eventId: event._id,
      name: event.eventName,
      eventType: event.eventType,
      date: event.startDate,
      attendees,
    }))
      .sort((a, b) => b.attendees - a.attendees)
      .slice(0, 5);

    const attendeeCoverage =
      activeUsers.length > 0 ? (uniqueAttendees / activeUsers.length) * 100 : 0;

    return {
      fiscalYearOptions: fiscalYears.map((year) => ({
        startYear: year,
        label: `July ${year} - June ${year + 1}`,
      })),
      selectedFiscalYear,
      selectedFiscalYearLabel: `July ${selectedFiscalYear} - June ${selectedFiscalYear + 1}`,
      overview: {
        eventsHosted: eventsInRange.length,
        totalAttendees,
        uniqueAttendees,
        activeUsers: activeUsers.length,
        newUsers: newUsersInRange.length,
        avgAttendeesPerEvent:
          eventsInRange.length > 0 ? totalAttendees / eventsInRange.length : 0,
        attendeeCoverage,
      },
      comparisons: {
        eventsHosted: toPercentChange(eventsInRange.length, previousEvents.length),
        totalAttendees: toPercentChange(totalAttendees, previousTotalAttendees),
        newUsers: toPercentChange(
          newUsersInRange.length,
          newUsersPreviousRange.length,
        ),
      },
      monthlyTrend,
      eventTypeBreakdown,
      topEvents,
    };
  },
});

export const getOfficerLeaderboard = query({
  args: { logtoId: v.string(), authToken: v.string() },
  handler: async (ctx, args) => {
    await requireCurrentUser(ctx, args.logtoId, args.authToken);
    const users = await ctx.db.query("users").collect();

    const officers = users.filter(
      (u) =>
        u.status === "active" &&
        (u.role === "General Officer" ||
          u.role === "Executive Officer" ||
          u.role === "Administrator"),
    );

    // Group by team
    const teams: Record<string, typeof officers> = {
      Internal: [],
      Events: [],
      Projects: [],
      Unassigned: [],
    };

    for (const officer of officers) {
      const team = officer.team || "Unassigned";
      if (!teams[team]) teams[team] = [];
      teams[team].push(officer);
    }

    // Get attendance data for each officer
    const officerData = await Promise.all(
      officers.map(async (officer) => {
        const userId = officer.logtoId ?? officer.authUserId ?? "";
        const attendees = await ctx.db
          .query("attendees")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .collect();
        return {
          _id: officer._id,
          name: officer.name,
          avatar: officer.avatar,
          role: officer.role,
          position: officer.position,
          team: officer.team || "Unassigned",
          points: officer.points || 0,
          eventsAttended: officer.eventsAttended || 0,
          totalAttendances: attendees.length,
        };
      }),
    );

    // Calculate team metrics
    const teamMetrics = Object.entries(teams)
      .filter(([_, members]) => members.length > 0)
      .map(([teamName, members]) => {
        const teamOfficerData = officerData.filter((o) => o.team === teamName);
        const totalAttendances = teamOfficerData.reduce((sum, o) => sum + o.totalAttendances, 0);
        const totalPoints = teamOfficerData.reduce((sum, o) => sum + o.points, 0);
        return {
          team: teamName,
          memberCount: members.length,
          totalAttendances,
          totalPoints,
          attendanceRate: members.length > 0 ? totalAttendances / members.length : 0,
          members: teamOfficerData.sort((a, b) => b.totalAttendances - a.totalAttendances),
        };
      })
      .sort((a, b) => b.attendanceRate - a.attendanceRate);

    return { teamMetrics, officers: officerData };
  },
});
