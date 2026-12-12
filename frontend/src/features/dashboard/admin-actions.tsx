"use client";

import { useEffect, useState } from "react";
import { Combobox } from "../../components/ui/combobox";
import {
  changeAccountStatus,
  changeProviderStatus,
  createModerator,
  resetAdminPassword,
  resolveReport,
  requireResourceId,
  getAdminSelectionOptions,
  listReports,
} from "../../lib/api/dashboard";
import type { DashboardSection, ModeratorInput, ReportRow } from "../../types/dashboard";
import type { AdminSelectionOptions } from "../../types/dashboard";
import { ActionForm, Field, Select, type StaffSession } from "./shared";

export function AdminActions({
  section,
  session,
  onDone,
}: {
  section: DashboardSection;
  session: StaffSession;
  onDone?: () => void;
}) {
  const [options, setOptions] = useState<AdminSelectionOptions>();
  const [optionsError, setOptionsError] = useState("");
  const [providerType, setProviderType] = useState("airline");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [moderatorRole, setModeratorRole] = useState("Airline Moderator");
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [reportsLoaded, setReportsLoaded] = useState(false);
  const [reportsRevision, setReportsRevision] = useState(0);
  useEffect(() => {
    if (!["accounts", "providers", "moderators"].includes(section)) return;
    let active = true;
    getAdminSelectionOptions().then((value) => { if (active) setOptions(value); })
      .catch(() => { if (active) setOptionsError("Target choices could not be loaded. Retry the dashboard before continuing."); });
    return () => { active = false; };
  }, [section]);
  function refreshReports() {
    setReports([]);
    setReportsLoaded(false);
    setOptionsError("");
    setReportsRevision((revision) => revision + 1);
    listReports({ status: "Open", page: 1, limit: 100 })
      .then((result) => setReports(result.reports))
      .catch(() => setOptionsError("Open report targets could not be loaded."))
      .finally(() => setReportsLoaded(true));
  }
  useEffect(() => {
    if (section !== "moderation") return;
    let active = true;
    listReports({ status: "Open", page: 1, limit: 100 }).then((result) => { if (active) setReports(result.reports); }).catch(() => { if (active) setOptionsError("Open report targets could not be loaded."); }).finally(() => { if (active) setReportsLoaded(true); });
    return () => { active = false; };
  }, [section]);
  const accountChoices = options?.accounts.map((item) => ({ value: item.id, label: `${item.name} · ${item.email}`, description: `${item.role} · ${item.status}` })) ?? [];
  const selectedAccount = options?.accounts.find((item) => item.id === selectedAccountId);
  const accountActions = selectedAccount?.status === "Active"
    ? ["suspend"]
    : selectedAccount?.status === "Suspended"
      ? ["reactivate"]
      : [];
  const refreshOptions = () => getAdminSelectionOptions().then(setOptions).catch(() => {
    setOptionsError("Target choices could not be refreshed. Retry before continuing.");
  });
  const airlineChoices = options?.airlines.map((item) => ({ value: item.id, label: item.name, description: `${item.code} · ${item.status}` })) ?? [];
  const hotelChoices = options?.hotels.map((item) => ({ value: item.id, label: item.name, description: [item.cityName, item.countryCode, item.status].filter(Boolean).join(" · ") })) ?? [];
  if (section === "accounts")
    return (
      <div className="space-y-5">
        <ActionForm
          session={session}
          onDone={onDone}
          title="Change account status"
          description="Choose the account by name and email. Administrator accounts cannot be suspended. Account deletion is not supported by the admin API."
          prepare={(values) => {
            const id = requireResourceId(values.id);
            const action =
              values.action === "reactivate" ? "reactivate" : "suspend";
            const account = options?.accounts.find((item) => item.id === id);
            const expectedAction = account?.status === "Active"
              ? "suspend"
              : account?.status === "Suspended"
                ? "reactivate"
                : undefined;
            if (!expectedAction || action !== expectedAction) {
              throw {
                statusCode: 409,
                message: "This account is not in a state that supports that action. Refresh the account choices and try again.",
              };
            }
            return {
              description: `${action === "suspend" ? "Suspend" : "Reactivate"} account ${id}? Suspension revokes its sessions and blocks access. This does not change provider status.`,
              run: async () => {
                try {
                  const result = await changeAccountStatus(id, action);
                  await refreshOptions();
                  return `Account ${result.id}: ${result.status}.`;
                } catch (failure) {
                  if ((failure as { statusCode?: number })?.statusCode === 409) {
                    await refreshOptions();
                    throw {
                      statusCode: 409,
                      message: "This account’s status changed before the action completed. The account choices were refreshed; select the available action and try again.",
                    };
                  }
                  throw failure;
                }
              },
            };
          }}
        >
          <AdminChoicePicker id="account-target" label="Account" name="id" options={accountChoices} required loading={!options && !optionsError} loadError={optionsError} onRetry={() => { setOptionsError(""); void refreshOptions(); }} onSelect={setSelectedAccountId} placeholder="Choose an account" searchPlaceholder="Search by name or email" />
          <Select
            label="Account action"
            name="action"
            options={accountActions}
            value={accountActions[0] ?? ""}
          />
          {selectedAccount?.status === "Deactivated" && <p className="text-sm text-zinc-600 dark:text-zinc-400">Deactivated accounts cannot be suspended or reactivated here.</p>}
        </ActionForm>
        <ActionForm
          session={session}
          title="Set a temporary password"
          description="Choose a registered user or moderator. They must replace this password after their next sign-in."
          prepare={(values) => {
            const id = requireResourceId(values.id);
            const account = options?.accounts.find((item) => item.id === id);
            if (!account) throw new Error("Choose an account to reset.");
            const temporaryPassword = values.temporaryPassword;
            if (temporaryPassword.length < 8 || !/[A-Za-z]/.test(temporaryPassword) || !/\d/.test(temporaryPassword)) {
              throw {
                message: "Use at least eight characters, including one letter and one number.",
                error: [{ field: "temporaryPassword", messages: ["Use at least eight characters, including one letter and one number."] }],
              };
            }
            return {
              description: `Set a temporary password for ${account.name} (${account.email})? They must change it after signing in. The password is not shown here.`,
              run: async () => {
                const result = await resetAdminPassword(id, temporaryPassword);
                return result.message;
              },
            };
          }}
        >
          <AdminChoicePicker id="account-password-target" label="Account to reset" name="id" options={accountChoices} required loading={!options && !optionsError} loadError={optionsError} onRetry={() => { setOptionsError(""); void refreshOptions(); }} placeholder="Choose a user or moderator" searchPlaceholder="Search by name or email" />
          <Field label="Temporary password" name="temporaryPassword" type="password" autoComplete="new-password" minLength={8} required hint="At least 8 characters, with a letter and a number." />
        </ActionForm>
      </div>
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
          value={providerType}
          onChange={setProviderType}
        />
        <AdminChoicePicker key={providerType} id="provider-target" label={providerType === "hotel" ? "Hotel" : "Airline"} name="id" options={providerType === "hotel" ? hotelChoices : airlineChoices} required loading={!options && !optionsError} loadError={optionsError} onRetry={() => { setOptionsError(""); getAdminSelectionOptions().then(setOptions).catch(() => setOptionsError("Target choices could not be loaded.")); }} placeholder={`Choose a ${providerType}`} searchPlaceholder={`Search ${providerType}s`} />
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
          value={moderatorRole}
          onChange={setModeratorRole}
        />
        <AdminChoicePicker key={moderatorRole} id="moderator-provider" label={moderatorRole === "Hotel Moderator" ? "Assigned hotel" : "Assigned airline"} name="providerId" options={moderatorRole === "Hotel Moderator" ? hotelChoices : airlineChoices} required loading={!options && !optionsError} loadError={optionsError} onRetry={() => { setOptionsError(""); getAdminSelectionOptions().then(setOptions).catch(() => setOptionsError("Target choices could not be loaded.")); }} placeholder="Choose a provider" searchPlaceholder="Search providers" />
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
        onDone={() => { onDone?.(); refreshReports(); }}
        title="Moderate content"
        description="Resolve an open content report by hiding or permanently deleting its reported content. The report status and audit record are updated together. Deleted content cannot be restored from this dashboard."
        prepare={(values) => {
          const id = requireResourceId(values.id),
            report = reports.find((item) => item.id === id),
            action = values.action === "delete" ? "delete" : "hide";
          if (!report) throw new Error("Choose an open report before continuing.");
          return {
            description: `${action === "delete" ? "Permanently delete" : "Hide"} the content in report ${id}? ${action === "delete" ? "This is irreversible." : "This removes the content from public access."}`,
            run: async () => {
              const result = await resolveReport(id, action);
              return `Report ${result.id}: ${result.status}.`;
            },
          };
        }}
      >
        <AdminChoicePicker key={reportsRevision} id="moderation-target" label="Open reported content" name="id" options={reports.map((report) => ({ value: report.id, label: `${report.contentType} · ${report.reason}`, description: report.status }))} loading={!reportsLoaded} loadError={optionsError} onRetry={refreshReports} placeholder="Choose a reported item" searchPlaceholder="Search open reports" />
        {reportsLoaded && reports.length === 0 && !optionsError && <p className="text-sm text-muted">There are no open reported items to moderate.</p>}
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

function AdminChoicePicker(props: {
  id: string; label: string; name?: string; options: Array<{ value: string; label: string; description?: string }>;
  required?: boolean; loading?: boolean; loadError?: string; onRetry?: () => void; placeholder: string; searchPlaceholder: string;
  onSelect?: (value: string) => void;
}) {
  const [value, setValue] = useState("");
  return <Combobox {...props} value={value} onChange={(next) => { setValue(next); props.onSelect?.(next); }} />;
}
