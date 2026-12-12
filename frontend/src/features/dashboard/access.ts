import type {
  DashboardSection,
  DashboardUser,
  StaffRole,
} from "../../types/dashboard";
import { staffRoles } from "../../types/dashboard";
import { canRoleAccessPath, dashboardAccessSections } from "../../lib/config/route-access";

export const sectionLabels: Record<DashboardSection, string> = {
  overview: "Overview",
  accounts: "Accounts",
  providers: "Provider status",
  moderators: "Create moderator",
  bookings: "Booking overview",
  reports: "Report queue",
  moderation: "Content moderation",
  audit: "Audit log",
  "flight-bookings": "Flight bookings & passengers",
  "hotel-reservations": "Hotel reservations",
};
export const roleSections: Record<StaffRole, DashboardSection[]> = dashboardAccessSections as Record<StaffRole, DashboardSection[]>;
export function isStaff(
  user: DashboardUser,
): user is DashboardUser & { role: StaffRole } {
  return (
    staffRoles.some((role) => role === user.role) && !user.mustChangePassword
  );
}
export function canOpen(
  user: DashboardUser,
  section: string,
): section is DashboardSection {
  return isStaff(user) && canRoleAccessPath(user, `/dashboard/${section}`);
}
export const passwordChangeInstructions =
  "Change your temporary password through the existing account password-change workflow, then sign in again and check access.";

/** Recognize the current guard response without treating an ordinary permission denial as a session grant. */
export function requiresPasswordChange(error: unknown): boolean {
  const failure = error as { statusCode?: number; message?: unknown } | null;
  return (
    failure?.statusCode === 403 &&
    failure.message ===
      "Change your temporary password before accessing this resource"
  );
}

export function dashboardMessage(error: unknown): string {
  const code = (error as { statusCode?: number })?.statusCode;
  if (code === 401) return "Your session has ended. Sign in again and retry.";
  if (requiresPasswordChange(error)) return passwordChangeInstructions;
  if (code === 403)
    return "Access denied. Your current account or provider assignment does not permit this action.";
  if (code === 404)
    return "The resource was not found or is not available to your account.";
  if (code === 409) {
    const conflictMessage = (error as { message?: unknown })?.message;
    return typeof conflictMessage === "string"
      ? conflictMessage
      : "The resource changed or the action conflicts with its current state. Refresh before trying again.";
  }
  if (code === 503) return "This service is unavailable. Try again later.";
  const message = (error as { message?: unknown })?.message;
  if (typeof message === "string") return message;
  if (
    Array.isArray(message) &&
    message.every((item) => typeof item === "string")
  )
    return message.join(" ");
  return "The request could not be completed. Try again.";
}
