/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import type * as accountStatusTransition from "../accountStatusTransition.js";
import type * as ai from "../ai.js";
import type * as constitutionAudit from "../constitutionAudit.js";
import type * as constitutionPublication from "../constitutionPublication.js";
import type * as constitutionTransition from "../constitutionTransition.js";
import type * as constitutions from "../constitutions.js";
import type * as crons from "../crons.js";
import type * as directOnboardings from "../directOnboardings.js";
import type * as eventPoints from "../eventPoints.js";
import type * as eventRequestTransition from "../eventRequestTransition.js";
import type * as eventTimeRange from "../eventTimeRange.js";
import type * as events from "../events.js";
import type * as fundDepositTransition from "../fundDepositTransition.js";
import type * as fundDeposits from "../fundDeposits.js";
import type * as fundRequestTransition from "../fundRequestTransition.js";
import type * as fundRequests from "../fundRequests.js";
import type * as googleCalendar from "../googleCalendar.js";
import type * as googleCalendarEventUtils from "../googleCalendarEventUtils.js";
import type * as googleCalendarIds from "../googleCalendarIds.js";
import type * as googleCalendarQueries from "../googleCalendarQueries.js";
import type * as googleGroupAssignments from "../googleGroupAssignments.js";
import type * as internalEvents from "../internalEvents.js";
import type * as legalVersions from "../legalVersions.js";
import type * as links from "../links.js";
import type * as logs from "../logs.js";
import type * as logtoIdentity from "../logtoIdentity.js";
import type * as migrations_clearLegacyResumes from "../migrations/clearLegacyResumes.js";
import type * as notifications from "../notifications.js";
import type * as officerInvitationAuthority from "../officerInvitationAuthority.js";
import type * as officerInvitationTransition from "../officerInvitationTransition.js";
import type * as officerInvitations from "../officerInvitations.js";
import type * as officerRejections from "../officerRejections.js";
import type * as organizationSettings from "../organizationSettings.js";
import type * as permissions from "../permissions.js";
import type * as publicPublishedEvent from "../publicPublishedEvent.js";
import type * as reimbursementTransition from "../reimbursementTransition.js";
import type * as reimbursements from "../reimbursements.js";
import type * as resume from "../resume.js";
import type * as sponsorDomains from "../sponsorDomains.js";
import type * as userAuth from "../userAuth.js";
import type * as userAuthWrite from "../userAuthWrite.js";
import type * as userProvisioning from "../userProvisioning.js";
import type * as userRoleAssignment from "../userRoleAssignment.js";
import type * as users from "../users.js";
import type * as vcoPipeline from "../vcoPipeline.js";
import type * as weekLabelSettings from "../weekLabelSettings.js";

/**
 * A utility for referencing Convex functions in your app's API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
declare const fullApi: ApiFromModules<{
  accountStatusTransition: typeof accountStatusTransition;
  ai: typeof ai;
  constitutionAudit: typeof constitutionAudit;
  constitutionPublication: typeof constitutionPublication;
  constitutionTransition: typeof constitutionTransition;
  constitutions: typeof constitutions;
  crons: typeof crons;
  directOnboardings: typeof directOnboardings;
  eventPoints: typeof eventPoints;
  eventRequestTransition: typeof eventRequestTransition;
  eventTimeRange: typeof eventTimeRange;
  events: typeof events;
  fundDepositTransition: typeof fundDepositTransition;
  fundDeposits: typeof fundDeposits;
  fundRequestTransition: typeof fundRequestTransition;
  fundRequests: typeof fundRequests;
  googleCalendar: typeof googleCalendar;
  googleCalendarEventUtils: typeof googleCalendarEventUtils;
  googleCalendarIds: typeof googleCalendarIds;
  googleCalendarQueries: typeof googleCalendarQueries;
  googleGroupAssignments: typeof googleGroupAssignments;
  internalEvents: typeof internalEvents;
  legalVersions: typeof legalVersions;
  links: typeof links;
  logs: typeof logs;
  logtoIdentity: typeof logtoIdentity;
  "migrations/clearLegacyResumes": typeof migrations_clearLegacyResumes;
  notifications: typeof notifications;
  officerInvitationAuthority: typeof officerInvitationAuthority;
  officerInvitationTransition: typeof officerInvitationTransition;
  officerInvitations: typeof officerInvitations;
  officerRejections: typeof officerRejections;
  organizationSettings: typeof organizationSettings;
  permissions: typeof permissions;
  publicPublishedEvent: typeof publicPublishedEvent;
  reimbursementTransition: typeof reimbursementTransition;
  reimbursements: typeof reimbursements;
  resume: typeof resume;
  sponsorDomains: typeof sponsorDomains;
  userAuth: typeof userAuth;
  userAuthWrite: typeof userAuthWrite;
  userProvisioning: typeof userProvisioning;
  userRoleAssignment: typeof userRoleAssignment;
  users: typeof users;
  vcoPipeline: typeof vcoPipeline;
  weekLabelSettings: typeof weekLabelSettings;
}>;
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;
