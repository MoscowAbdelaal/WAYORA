"use client";

import {
  changeAccountStatus,
  changeProviderStatus,
  createModerator,
  moderateContent,
  requireResourceId,
} from "../../lib/api/dashboard";
import type { DashboardSection, ModeratorInput } from "../../types/dashboard";
import { ActionForm, Field, Select, type StaffSession } from "./shared";

const idPattern = "[a-fA-F0-9]{24}";
export function AdminActions({
  section,
  session,
  onDone,
}: {
  section: DashboardSection;
  session: StaffSession;
  onDone?: () => void;
}) {
  if (section === "accounts")
    return (
      <ActionForm
        session={session}
        onDone={onDone}
        title="Change account status"
        description="Account listings currently omit IDs. Use only a verified account ID supplied through an authorized source; never infer an ID from a name or email. Administrator accounts cannot be suspended. Account deletion is not supported by the admin API."
        prepare={(values) => {
          const id = requireResourceId(values.id);
          const action =
            values.action === "reactivate" ? "reactivate" : "suspend";
          return {
            description: `${action === "suspend" ? "Suspend" : "Reactivate"} account ${id}? Suspension revokes its sessions and blocks access. This does not change provider status.`,
            run: async () => {
              const result = await changeAccountStatus(id, action);
              return `Account ${result.id}: ${result.status}.`;
            },
          };
        }}
      >
        <Field
          label="Verified account ID"
          name="id"
          required
          pattern={idPattern}
        />
        <Select
          label="Account action"
          name="action"
          options={["suspend", "reactivate"]}
          defaultValue="suspend"
        />
      </ActionForm>
    );
  if (section === "providers")
    return (
      <ActionForm
        session={session}
        title="Change provider status"
        description="This changes an airline or hotel provider, not its moderator's account. Deactivation removes its availability from new searches/bookings; existing bookings remain subject to their normal policies. Obtain the canonical provider ID from the responsible team."
        prepare={(values) => {
          const id = requireResourceId(values.id),
            type = values.type === "hotel" ? "hotel" : "airline",
            action =
              values.action === "reactivate" ? "reactivate" : "deactivate";
          return {
            description: `${action} ${type} provider ${id}? This affects new availability and is separate from account suspension.`,
            run: async () => {
              const result = await changeProviderStatus(type, id, action);
              return `${type} ${result.id}: ${result.status}.`;
            },
          };
        }}
      >
        <Select
          label="Provider type"
          name="type"
          options={["airline", "hotel"]}
          defaultValue="airline"
        />
        <Field
          label="Verified provider ID"
          name="id"
          required
          pattern={idPattern}
        />
        <Select
          label="Provider action"
          name="action"
          options={["deactivate", "reactivate"]}
          defaultValue="deactivate"
        />
      </ActionForm>
    );
  if (section === "moderators")
    return (
      <ActionForm
        session={session}
        title="Create moderator"
        description="Create a moderator assigned to one canonical airline or hotel. They must change their temporary password after login. An invitation is sent only when the backend SMTP service is configured; creation does not prove email delivery. Existing role/provider reassignment has no API yet."
        prepare={(values) => {
          requireResourceId(values.providerId);
          if (
            !/[A-Za-z]/.test(values.temporaryPassword) ||
            !/\d/.test(values.temporaryPassword) ||
            values.temporaryPassword.length < 8
          )
            throw {
              message:
                "Temporary password needs at least eight characters, one letter and one digit.",
              error: [
                {
                  field: "temporaryPassword",
                  messages: [
                    "Use at least eight characters, including one letter and one digit.",
                  ],
                },
              ],
            };
          const input: ModeratorInput = {
            name: values.name,
            email: values.email,
            providerId: values.providerId,
            temporaryPassword: values.temporaryPassword,
            role:
              values.role === "Hotel Moderator"
                ? "Hotel Moderator"
                : "Airline Moderator",
          };
          return {
            description: `Create ${input.role} ${input.name} (${input.email}) assigned to provider ${input.providerId}?`,
            run: async () => {
              const result = await createModerator(input);
              return `${result.name} created as ${result.role}; account ID ${result.id}, assigned provider ${result.assignedProviderId}.`;
            },
          };
        }}
      >
        <Field label="Moderator name" name="name" required />
        <Field label="Moderator email" name="email" type="email" required />
        <Select
          label="Moderator role"
          name="role"
          options={["Airline Moderator", "Hotel Moderator"]}
          defaultValue="Airline Moderator"
        />
        <Field
          label="Assigned provider ID"
          name="providerId"
          required
          pattern={idPattern}
        />
        <Field
          label="Temporary password"
          name="temporaryPassword"
          type="password"
          required
          minLength={8}
        />
      </ActionForm>
    );
  if (section === "moderation")
    return (
      <ActionForm
        session={session}
        title="Moderate content"
        description="Hide or permanently delete a known content item. For a reported item, prefer the report queue so resolution and the report status stay coordinated. Deleted content cannot be restored from this dashboard."
        prepare={(values) => {
          const id = requireResourceId(values.id),
            type = values.type as "post" | "comment" | "review" | "itinerary",
            action = values.action === "delete" ? "delete" : "hide";
          return {
            description: `${action === "delete" ? "Permanently delete" : "Hide"} ${type} ${id}? ${action === "delete" ? "This is irreversible." : "This removes the content from public access."}`,
            run: async () => {
              await moderateContent(type, id, action);
              return `${type} ${id}: ${action === "delete" ? "deleted" : "hidden"}.`;
            },
          };
        }}
      >
        <Select
          label="Content type"
          name="type"
          options={["post", "comment", "review", "itinerary"]}
          defaultValue="post"
        />
        <Field label="Content ID" name="id" required pattern={idPattern} />
        <Select
          label="Moderation action"
          name="action"
          options={["hide", "delete"]}
          defaultValue="hide"
        />
      </ActionForm>
    );
  return null;
}
