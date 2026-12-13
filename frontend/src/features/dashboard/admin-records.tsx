"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/button";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Spinner } from "../../components/ui/spinner";
import {
  getAdminContent,
  getReport,
  listAccounts,
  listAdminBookings,
  listAuditLogs,
  listReports,
  resolveReport,
  type DashboardFilters,
} from "../../lib/api/dashboard";
import type {
  AccountRow,
  AuditRow,
  BookingRow,
  PageInfo,
  ReportRow,
} from "../../types/dashboard";
import { dashboardMessage } from "./access";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import {
  ActionForm,
  Cell,
  Field,
  formValues,
  Pager,
  Select,
  Table,
  type StaffSession,
  ValidationContext,
} from "./shared";
import {
  backendFieldErrors,
  bookingInstantFilters,
  type FieldErrors,
} from "./validation";

export type RecordsSection = "accounts" | "bookings" | "reports" | "audit";
const auditActions = [
  "",
  "account_suspended",
  "account_reactivated",
  "provider_deactivated",
  "provider_reactivated",
  "content_hidden",
  "content_deleted",
  "content_report_dismissed",
];
const auditTargets = [
  "",
  "account",
  "airline",
  "hotel",
  "blog_post",
  "blog_comment",
  "hotel_review",
  "itinerary",
  "content_report",
];
function Filters({ section }: { section: RecordsSection }) {
  if (section === "accounts")
    return (
      <>
        <Field label="Name or email" name="search" />
        <Select
          label="Role"
          name="role"
          options={[
            "",
            "Registered User",
            "Administrator",
            "Airline Moderator",
            "Hotel Moderator",
          ]}
        />
        <Select
          label="Account status"
          name="status"
          options={["", "Active", "Suspended", "Deactivated"]}
        />
      </>
    );
  if (section === "bookings")
    return (
      <>
        <Select
          label="Booking type"
          name="bookingType"
          options={["", "flight", "hotel"]}
        />
        <Field label="Booking status" name="status" hint="Use the exact status value from the source record." />
        <Field
          label="Start date and time"
          name="dateFrom"
          placeholder="2026-12-01T00:00:00Z"
          hint="Include Z or an explicit timezone offset. No calendar timezone is inferred."
        />
        <Field
          label="End date and time"
          name="dateTo"
          placeholder="2026-12-01T23:59:59.999Z"
          hint="Inclusive exact instant, for example the final day's end in your chosen offset. Date-only conversion is not assumed."
        />
      </>
    );
  if (section === "reports")
    return (
      <>
        <Select
          label="Report status"
          name="status"
          options={["", "Open", "Resolved", "Dismissed", "Hidden", "Deleted"]}
          defaultValue="Open"
        />
        <Select
          label="Reported content type"
          name="contentType"
          options={["", "post", "comment", "review", "itinerary"]}
        />
      </>
    );
  return (
    <>
      <Select label="Audit action" name="action" options={auditActions} />
      <Select
        label="Audit target type"
        name="targetType"
        options={auditTargets}
      />
    </>
  );
}
function money(amount: BookingRow["amount"]) {
  return formatMinorUnits(amount.value, amount.currency);
}
function date(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? value : parsed.toLocaleString();
}

export function AdminRecords({
  section,
  session,
  revision = 0,
}: {
  section: RecordsSection;
  session: StaffSession;
  revision?: number;
}) {
  const [page, setPage] = useState(1),
    [reload, setReload] = useState(0);
  const [filters, setFilters] = useState<DashboardFilters>(
    section === "reports" ? { status: "Open" } : {},
  );
  const [data, setData] = useState<{
    rows: ReactNode[];
    pagination: PageInfo;
  }>();
  const [completed, setCompleted] = useState(""),
    [error, setError] = useState("");
  const requestKey = JSON.stringify({
    section,
    filters,
    page,
    reload,
    revision,
  });
  const busy = completed !== requestKey;
  const [report, setReport] = useState<ReportRow>();
  const [reportedContent, setReportedContent] = useState<Record<string, unknown>>();
  const [contentError, setContentError] = useState("");
  const [resolutionNotice, setResolutionNotice] = useState("");
  const [filterErrors, setFilterErrors] = useState<FieldErrors>({});
  const [filterError, setFilterError] = useState("");
  const [detailError, setDetailError] = useState(""),
    [detailBusy, setDetailBusy] = useState(false);
  const detailRequest = useRef<AbortController | null>(null);
  useEffect(() => () => detailRequest.current?.abort(), []);
  async function openReport(id: string) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setReport(undefined);
    setReportedContent(undefined);
    setContentError("");
    setDetailError("");
    setDetailBusy(true);
    try {
      const result = await getReport(id, controller.signal);
      if (!controller.signal.aborted) setReport(result);
      try {
        const target = await getAdminContent(result.contentType, result.contentId, controller.signal);
        if (!controller.signal.aborted) setReportedContent(target.content);
      } catch (failure) {
        if (!controller.signal.aborted) setContentError(dashboardMessage(failure));
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setDetailError(dashboardMessage(failure));
        session.failure(failure);
      }
    } finally {
      if (!controller.signal.aborted) setDetailBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    detailRequest.current?.abort();
    async function load() {
      try {
        const params = { ...filters, page, limit: 10 };
        let result: { rows: ReactNode[]; pagination: PageInfo };
        if (section === "accounts") {
          const response = await listAccounts(params, controller.signal);
          result = {
            pagination: response.pagination,
            rows: response.accounts.map((row: AccountRow, index) => (
              <tr key={`${row.email}-${index}`}>
                <Cell>
                  {row.name}
                  <br />
                  {row.email}
                </Cell>
                <Cell>{row.role}</Cell>
                <Cell>{row.status}</Cell>
                <Cell>{date(row.registrationDate)}</Cell>
              </tr>
            )),
          };
        } else if (section === "bookings") {
          const response = await listAdminBookings(params, controller.signal);
          result = {
            pagination: response.pagination,
            rows: response.bookings.map((row: BookingRow, index) => (
              <tr key={`${row.bookingType}-${row.bookingReference}-${index}`}>
                <Cell>
                  <details>
                    <summary className="cursor-pointer font-medium">
                      {row.bookingReference} ({row.bookingType})
                    </summary>
                    <dl className="mt-3 space-y-2">
                      <dt>Traveler</dt>
                      <dd>
                        {row.user.name} ({row.user.id})
                      </dd>
                      <dt>Provider</dt>
                      <dd>
                        {row.provider.name} ({row.provider.id})
                      </dd>
                      <dt>Service dates</dt>
                      <dd>
                        {date(row.dates.startDate)} – {date(row.dates.endDate)}
                      </dd>
                    </dl>
                  </details>
                </Cell>
                <Cell>{row.provider.name}</Cell>
                <Cell>{row.status}</Cell>
                <Cell>{money(row.amount)}</Cell>
              </tr>
            )),
          };
        } else if (section === "reports") {
          const response = await listReports(params, controller.signal);
          result = {
            pagination: response.pagination,
            rows: response.reports.map((row: ReportRow) => (
              <tr key={row.id}>
                <Cell>
                  {row.contentType}
                  <br />
                  {row.contentId}
                </Cell>
                <Cell>{row.reason}</Cell>
                <Cell>{row.status}</Cell>
                <Cell>
                  <Button
                    variant="outline"
                    onClick={() => void openReport(row.id)}
                  >
                    View report {row.id.slice(-6)}
                  </Button>
                </Cell>
              </tr>
            )),
          };
        } else {
          const response = await listAuditLogs(params, controller.signal);
          result = {
            pagination: response.pagination,
            rows: response.auditLogs.map((row: AuditRow) => (
              <tr key={row.id}>
                <Cell>{row.action}</Cell>
                <Cell>{row.targetType}</Cell>
                <Cell>{date(row.occurredAt)}</Cell>
                <Cell>
                  <details>
                    <summary className="cursor-pointer">
                      Audit record details
                    </summary>
                    <dl className="mt-3 space-y-2">
                      <dt>Record ID</dt>
                      <dd>{row.id}</dd>
                      <dt>Actor ID</dt>
                      <dd>{row.actorId}</dd>
                      <dt>Target ID</dt>
                      <dd>{row.targetId}</dd>
                    </dl>
                  </details>
                </Cell>
              </tr>
            )),
          };
        }
        if (!controller.signal.aborted) {
          setData(result);
          setError("");
          setFilterErrors({});
          setReport(undefined);
          setDetailBusy(false);
          setDetailError("");
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(dashboardMessage(failure));
          setFilterErrors(backendFieldErrors(failure));
          setData(undefined);
          session.failure(failure);
        }
      } finally {
        if (!controller.signal.aborted) setCompleted(requestKey);
      }
    }
    void load();
    return () => controller.abort();
    // Session callbacks are stable for the verified user; each request is tied to this mounted section.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, filters, page, reload, revision]);
  const headers =
    section === "accounts"
      ? ["Account", "Role", "Status", "Registered"]
      : section === "bookings"
        ? ["Booking details", "Provider", "Status", "Total"]
        : section === "reports"
          ? ["Content", "Reason", "Status", "Review"]
          : ["Action", "Target type", "Occurred", "Details"];
  return (
    <section className="space-y-5" aria-label={`${section} records`}>
      <ValidationContext.Provider value={filterErrors}>
        <form
          className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4"
          onSubmit={(event) => {
            event.preventDefault();
            const values = formValues(event.currentTarget);
            try {
              if (section === "bookings") bookingInstantFilters(values);
            } catch (failure) {
              setFilterError(dashboardMessage(failure));
              setFilterErrors(backendFieldErrors(failure));
              return;
            }
            setFilterError("");
            setFilterErrors({});
            setFilters(
              Object.fromEntries(
                Object.entries(values).filter(([, value]) => value),
              ),
            );
            setPage(1);
            setReload((value) => value + 1);
          }}
        >
          <Filters section={section} />
          <div className="flex justify-end sm:col-span-2 xl:col-span-4"><Button type="submit">Apply filters</Button></div>
        </form>
      </ValidationContext.Provider>
      {filterError && (
        <FeedbackMessage tone="error" title="Check the filters">
          {filterError}
        </FeedbackMessage>
      )}
      {busy && (
        <div role="status" className="flex items-center gap-2">
          <Spinner />
          Loading records…
        </div>
      )}
      {!busy && error && (
        <FeedbackMessage
          tone="error"
          title="Unable to load records"
          action={
            <Button
              variant="outline"
              onClick={() => setReload((value) => value + 1)}
            >
              Retry
            </Button>
          }
        >
          {error}
        </FeedbackMessage>
      )}
      {!busy &&
        data &&
        (data.rows.length ? (
          <Table headers={headers}>{data.rows}</Table>
        ) : (
          <FeedbackMessage tone="info" title="No matching records">
            Try adjusting the supported filters.
          </FeedbackMessage>
        ))}
      {!busy && data && (
        <Pager {...data.pagination} busy={busy} onPage={setPage} />
      )}
      {resolutionNotice && (
        <FeedbackMessage tone="success" title="Report action completed">
          {resolutionNotice}
        </FeedbackMessage>
      )}
      {!busy && detailBusy && <p role="status">Loading report details…</p>}
      {!busy && detailError && (
        <FeedbackMessage tone="error" title="Unable to load report">
          {detailError}
        </FeedbackMessage>
      )}
      {!busy && report && (
        <section className="space-y-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-700">
          <h2 className="text-lg font-semibold">Report details</h2>
          <dl className="grid gap-2 break-words text-sm sm:grid-cols-2">
            <dt>Report ID</dt>
            <dd>{report.id}</dd>
            <dt>Content</dt>
            <dd>
              {report.contentType} {report.contentId}
            </dd>
            <dt>Reason</dt>
            <dd>{report.reason}</dd>
            <dt>Reporter ID</dt>
            <dd>{report.reporterId}</dd>
            <dt>Status</dt>
            <dd>{report.status}</dd>
            <dt>Submitted</dt>
            <dd>{date(report.createdAt)}</dd>
            {report.resolutionAction && (
              <>
                <dt>Resolution</dt>
                <dd>
                  {report.resolutionAction} ·{" "}
                  {report.resolvedAt
                    ? date(report.resolvedAt)
                    : "Time unavailable"}
                </dd>
              </>
            )}
          </dl>
          <section aria-label="Reported content" className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-700">
            <h3 className="font-semibold">Reported content</h3>
            {reportedContent ? (
              <dl className="grid gap-2 break-words text-sm sm:grid-cols-2">
                {Object.entries(reportedContent).map(([key, value]) => (
                  <Fragment key={key}>
                    <dt className="font-medium">{key.replace(/([A-Z])/g, " $1")}</dt>
                    <dd className="whitespace-pre-wrap">{typeof value === "string" ? value : JSON.stringify(value)}</dd>
                  </Fragment>
                ))}
              </dl>
            ) : contentError ? (
              <p role="status">Reported content is unavailable: {contentError}</p>
            ) : (
              <p role="status">Loading reported content…</p>
            )}
          </section>
          {report.status === "Open" && (
            <ActionForm
              key={report.id}
              session={session}
              title="Resolve report"
              description="Dismiss the report, hide its content, or permanently delete its content. Resolution uses the coordinated report API and is audited."
              onDone={(message) => {
                setResolutionNotice(message);
                setReport(undefined);
                setReload((value) => value + 1);
              }}
              prepare={(values) => {
                const action = values.action as "dismiss" | "hide" | "delete";
                const current = report;
                return {
                  description: `${action} report ${current.id} for ${current.contentType} ${current.contentId}? ${action === "delete" ? "Content deletion is irreversible." : "The report will leave the open queue."}`,
                  run: async () => {
                    const result = await resolveReport(current.id, action);
                    return `Report ${result.id}: ${result.status}.`;
                  },
                };
              }}
            >
              <Select
                label="Report resolution"
                name="action"
                options={["dismiss", "hide", "delete"]}
                defaultValue="dismiss"
              />
            </ActionForm>
          )}
        </section>
      )}
      {section === "bookings" && (
        <p className="text-sm text-zinc-500">
          Expand a booking to view its traveler, provider and service dates.
          This overview is read-only; payment and reservation transactions are
          handled through the traveler booking pages.
        </p>
      )}
    </section>
  );
}
