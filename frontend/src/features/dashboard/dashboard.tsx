"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Skeleton } from "../../components/ui/skeleton";
import { getDashboardUser } from "../../lib/api/dashboard";
import type { DashboardSection, DashboardUser } from "../../types/dashboard";
import {
  canOpen,
  dashboardMessage,
  isStaff,
  passwordChangeInstructions,
  requiresPasswordChange,
  roleSections,
  sectionLabels,
} from "./access";
import { AdminActions } from "./admin-actions";
import { AdminRecords, type RecordsSection } from "./admin-records";
import { ProviderRecords } from "./provider-records";
import { AdminBookingAnalytics } from "./admin-booking-analytics";

export function Dashboard({ section }: { section: string }) {
  const [user, setUser] = useState<DashboardUser>(),
    [busy, setBusy] = useState(true),
    [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0),
    [revision, setRevision] = useState(0);
  const [verifiedSection, setVerifiedSection] = useState<string>();
  const [passwordChangeRequired, setPasswordChangeRequired] = useState(false);
  const refresh = useCallback(() => {
    setBusy(true);
    setUser(undefined);
    setError("");
    setPasswordChangeRequired(false);
    setAttempt((value) => value + 1);
  }, []);
  useEffect(() => {
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    getDashboardUser(controller.signal)
      .then((current) => {
        if (!controller.signal.aborted) {
          setUser(current);
          setError("");
          setPasswordChangeRequired(false);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setUser(undefined);
          setError(dashboardMessage(failure));
          setPasswordChangeRequired(requiresPasswordChange(failure));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setBusy(false);
          setVerifiedSection(section);
        }
      });
    return () => controller.abort();
  }, [section, attempt]);
  const failure = useCallback((cause: unknown) => {
    if (
      [401, 403].includes((cause as { statusCode?: number })?.statusCode ?? 0)
    ) {
      setUser(undefined);
      setError(dashboardMessage(cause));
      setPasswordChangeRequired(requiresPasswordChange(cause));
    }
  }, []);
  const session = useMemo(
    () => ({
      failure,
      verify: async () => {
        const current = await getDashboardUser();
        if (
          !user ||
          current.id !== user.id ||
          !canOpen(current, section) ||
          current.role !== user.role
        ) {
          const cause = {
            statusCode: 403,
            message:
              "Your session changed. Reload the dashboard before taking action.",
          };
          failure(cause);
          throw cause;
        }
      },
    }),
    [user, section, failure],
  );
  if (busy || verifiedSection !== section)
    return (
      <div role="status" aria-label="Loading dashboard" className="mx-auto w-full max-w-6xl space-y-6 p-6 sm:p-8">
        <span className="sr-only">Checking your dashboard access…</span>
        <div><Skeleton className="h-8 w-64" /><Skeleton className="mt-3 h-4 w-80 max-w-full" /></div>
        <div className="grid gap-5 lg:grid-cols-[16rem_1fr]"><Card className="space-y-3"><Skeleton className="h-5 w-32" />{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-11 w-full" />)}</Card><Card className="min-h-72"><Skeleton className="h-6 w-48" /><div className="mt-6 grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-20 w-full" />)}</div></Card></div>
      </div>
    );
  if (!user || !canOpen(user, section))
    return (
      <div className="mx-auto max-w-2xl space-y-5 p-6">
        <h1 className="text-2xl font-bold">Dashboard access unavailable</h1>
        <FeedbackMessage
          tone="error"
          title={
            passwordChangeRequired || user?.mustChangePassword
              ? "Password change required"
              : "Sign-in or permission required"
          }
        >
          {error ||
            (user?.mustChangePassword
              ? passwordChangeInstructions
              : "Your account cannot open this dashboard section. No privileged records have been requested.")}
        </FeedbackMessage>
        <Button onClick={refresh}>Check access again</Button>
        <Link
          className="ml-4 text-blue-700 underline dark:text-blue-300"
          href="/"
        >
          Return home
        </Link>
        {user && isStaff(user) && (
          <Link
            className="block text-blue-700 underline dark:text-blue-300"
            href="/dashboard"
          >
            Open your dashboard
          </Link>
        )}
      </div>
    );
  const active = section as DashboardSection;
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:px-8">
      <aside className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-700 dark:text-blue-300">
          WAYORA workspace
        </p>
        <p className="break-words font-semibold">{user.name}</p>
        <p className="text-sm text-zinc-500">{user.role}</p>
        <nav
          aria-label="Dashboard navigation"
          className="flex flex-wrap gap-2 lg:flex-col"
        >
          {roleSections[user.role as keyof typeof roleSections].map((entry) => (
            <Link
              key={entry}
              href={entry === "overview" ? "/dashboard" : `/dashboard/${entry}`}
              aria-current={active === entry ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-blue-600 ${active === entry ? "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}
            >
              {sectionLabels[entry]}
            </Link>
          ))}
        </nav>
        <Button variant="outline" onClick={refresh}>
          Refresh session
        </Button>
      </aside>
      <div key={`${user.id}-${active}`} className="min-w-0 space-y-6">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold">
            {user.role === "Administrator"
              ? "Admin"
              : user.role.replace(" Moderator", "")}{" "}
            · {sectionLabels[active]}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Live API data. Permissions and provider ownership remain enforced by
            the backend.
          </p>
        </header>
        {active === "overview" && <Overview user={user} />}
        {active === "bookings" && user.role === "Administrator" && (
          <AdminBookingAnalytics />
        )}
        {(["accounts", "bookings", "reports", "audit"] as string[]).includes(
          active,
        ) && (
          <AdminRecords
            section={active as RecordsSection}
            session={session}
            revision={revision}
          />
        )}
        <AdminActions
          section={active}
          session={session}
          onDone={() => setRevision((value) => value + 1)}
        />
        {active === "flight-bookings" && (
          <ProviderRecords kind="airline" session={session} assignedProviderId={user.assignedProviderId ?? undefined} />
        )}
        {active === "hotel-reservations" && (
          <ProviderRecords kind="hotel" session={session} assignedProviderId={user.assignedProviderId ?? undefined} />
        )}
      </div>
    </div>
  );
}
function Overview({ user }: { user: DashboardUser }) {
  const sections = isStaff(user)
    ? roleSections[user.role].filter((entry) => entry !== "overview")
    : [];
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {sections.map((entry) => (
          <Card key={entry} title={sectionLabels[entry]}>
            <Link
              className="rounded text-blue-700 underline focus:ring-2 focus:ring-blue-600 dark:text-blue-300"
              href={`/dashboard/${entry}`}
            >
              Open {sectionLabels[entry].toLowerCase()}
            </Link>
          </Card>
        ))}
      </div>
      {user.role === "Airline Moderator" && (
        <Card title="Flight management">
          {/* #236 owns flight CRUD; the dashboard links to it instead of duplicating it. */}
          <ul className="space-y-2">
            <li>
              <Link
                className="rounded text-blue-700 underline focus:ring-2 focus:ring-blue-600 dark:text-blue-300"
                href="/flights/manage"
              >
                Manage your airline&apos;s flights
              </Link>
            </li>
            <li>
              <Link
                className="rounded text-blue-700 underline focus:ring-2 focus:ring-blue-600 dark:text-blue-300"
                href="/flights/manage/policies"
              >
                Cancellation and extra-baggage policies
              </Link>
            </li>
          </ul>
        </Card>
      )}
      {user.role === "Hotel Moderator" && (
        <Card title="Hotel management">
          <Link
            className="rounded text-blue-700 underline focus:ring-2 focus:ring-blue-600 dark:text-blue-300"
            href="/hotels/manage"
          >
            Manage your hotel
          </Link>
        </Card>
      )}
      <p className="text-sm text-zinc-500">
        Current record counts appear alongside each list after it loads.
      </p>
    </>
  );
}
