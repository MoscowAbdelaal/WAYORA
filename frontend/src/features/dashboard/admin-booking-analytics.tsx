"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Spinner } from "../../components/ui/spinner";
import { TextField } from "../../components/ui/text-field";
import { getAdminBookingAnalytics } from "../../lib/api/dashboard";
import type { BookingAnalytics } from "../../types/dashboard";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import { dashboardMessage } from "./access";
import { apiFieldErrors } from "../../lib/api/field-errors";

function defaultPeriod() {
  const today = new Date();
  const dateTo = today.toISOString().slice(0, 10);
  return { dateFrom: `${dateTo.slice(0, 8)}01`, dateTo };
}

export function AdminBookingAnalytics() {
  const initial = defaultPeriod();
  const [dateFrom, setDateFrom] = useState(initial.dateFrom);
  const [dateTo, setDateTo] = useState(initial.dateTo);
  const [period, setPeriod] = useState(initial);
  const [data, setData] = useState<BookingAnalytics>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dateErrors, setDateErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const controller = new AbortController();
    getAdminBookingAnalytics(period, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          const fields = apiFieldErrors(failure);
          const dateFields = Object.fromEntries(Object.entries(fields).filter(([field]) => field === "dateFrom" || field === "dateTo"));
          setDateErrors(dateFields);
          setError(Object.keys(dateFields).length ? "" : dashboardMessage(failure));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [period]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dateFrom || !dateTo || dateFrom > dateTo) {
      setDateErrors({ ...(!dateFrom ? { dateFrom: "Choose a start date." } : {}), ...(!dateTo ? { dateTo: "Choose an end date." } : dateFrom > dateTo ? { dateTo: "The end date must be on or after the start date." } : {}) });
      return;
    }
    setDateErrors({});
    setError("");
    const nextPeriod = { dateFrom, dateTo };
    if (nextPeriod.dateFrom !== period.dateFrom || nextPeriod.dateTo !== period.dateTo) {
      setLoading(true);
      setPeriod(nextPeriod);
    }
  }

  return (
    <Card title="Bookings and revenue by provider" subtitle="Net revenue is successful payments less completed refunds, in the platform currency. Dates use UTC and include both selected days.">
      <form onSubmit={submit} className="mb-6 grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" noValidate>
        <TextField id="analytics-date-from" label="From date (UTC)" type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setDateErrors((current) => ({ ...current, dateFrom: "" })); }} required error={dateErrors.dateFrom} />
        <TextField id="analytics-date-to" label="To date (UTC)" type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setDateErrors((current) => ({ ...current, dateTo: "" })); }} required error={dateErrors.dateTo} />
        <Button type="submit" disabled={loading}>Apply period</Button>
      </form>
      {error && <FeedbackMessage tone="error" title="Analytics unavailable">{error}</FeedbackMessage>}
      {loading && <Spinner label="Loading provider analytics…" />}
      {!loading && !error && data && (
        data.providers.length === 0 ? (
          <p className="rounded-lg border border-line bg-surface-muted p-4 text-sm text-muted">No provider bookings were created during this period.</p>
        ) : (
          <div className="max-w-full overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Booking count and net revenue by provider from {data.period.dateFrom} through {data.period.dateTo}</caption>
              <thead className="bg-surface-muted"><tr>
                <th scope="col" className="whitespace-nowrap p-3 font-semibold">Provider</th>
                <th scope="col" className="whitespace-nowrap p-3 font-semibold">Type</th>
                <th scope="col" className="whitespace-nowrap p-3 text-right font-semibold">Bookings</th>
                <th scope="col" className="whitespace-nowrap p-3 text-right font-semibold">Net revenue</th>
              </tr></thead>
              <tbody className="divide-y divide-line">{data.providers.map((provider) => (
                <tr key={`${provider.bookingType}-${provider.providerId}`}>
                  <th scope="row" className="max-w-xs break-words p-3 font-medium">{provider.providerName || "Unnamed provider"}</th>
                  <td className="p-3 capitalize">{provider.bookingType}</td>
                  <td className="p-3 text-right tabular-nums">{provider.bookingCount}</td>
                  <td className="p-3 text-right tabular-nums">{formatMinorUnits(provider.revenue.value, provider.revenue.currency)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )
      )}
    </Card>
  );
}
