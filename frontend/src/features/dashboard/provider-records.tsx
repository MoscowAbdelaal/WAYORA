"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { Combobox } from "../../components/ui/combobox";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { confirmAction } from "../../components/ui/confirm-action";
import {
  downloadFlightPassengersCsv,
  listFlightBookings,
  listHotelReservations,
  cancelHotelReservationByProvider,
} from "../../lib/api/dashboard";
import { listMyFlights } from "../../lib/api/flight-management";
import type { ManagedFlight } from "../../types/flights";
import type { FlightManifest, HotelReservations } from "../../types/dashboard";
import { dashboardMessage } from "./access";
import {
  Cell,
  formValues,
  Pager,
  Select,
  Table,
  type StaffSession,
} from "./shared";

export function ProviderRecords({
  kind,
  session,
  assignedProviderId,
}: {
  kind: "airline" | "hotel";
  session: StaffSession;
  assignedProviderId?: string;
}) {
  const [selection, setSelection] = useState<{
    id: string;
    status?: string;
    request: number;
  }>();
  const submitting = useRef(false);
  const [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [completed, setCompleted] = useState(""),
    [error, setError] = useState("");
  const [flight, setFlight] = useState<FlightManifest>(),
    [hotel, setHotel] = useState<HotelReservations>();
  const [myFlights, setMyFlights] = useState<ManagedFlight[]>([]);
  const [selectedFlightId, setSelectedFlightId] = useState("");
  const [selectionError, setSelectionError] = useState("");
  const [flightsError, setFlightsError] = useState("");
  const [csvError, setCsvError] = useState("");
  const [cancellingReservationId, setCancellingReservationId] = useState<string>();
  const [cancellationError, setCancellationError] = useState("");
  const [cancellationNotice, setCancellationNotice] = useState("");
  const [downloadingCsv, setDownloadingCsv] = useState(false);
  useEffect(() => {
    if (kind !== "airline") return;
    let active = true;
    listMyFlights().then((page) => { if (active) setMyFlights(page.items); }).catch(() => { if (active) setFlightsError("Assigned flights could not be loaded."); });
    return () => { active = false; };
  }, [kind]);
  const requestPage = kind === "airline" ? page : 1;
  const requestKey = JSON.stringify({ kind, selection, page: requestPage, revision });
  const busy = !!selection && completed !== requestKey;
  async function downloadPassengerList() {
    if (!flight || !selection || downloadingCsv) return;
    setDownloadingCsv(true);
    setCsvError("");
    try {
      const file = await downloadFlightPassengersCsv(selection.id);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `passengers-${flight.flight.flightNumber}-${flight.flight.departureLocalDate}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      setCsvError(dashboardMessage(failure));
    } finally {
      setDownloadingCsv(false);
    }
  }
  async function cancelHotelReservation(reservation: HotelReservations["items"][number]) {
    if (reservation.status !== "Confirmed" || cancellingReservationId) return;
    if (!await confirmAction({ title: `Cancel reservation ${reservation.bookingReference}?`, description: 'The guest will receive a full refund.', confirmLabel: 'Cancel reservation' })) return;
    setCancellationError("");
    setCancellationNotice("");
    setCancellingReservationId(reservation.id);
    try {
      await cancelHotelReservationByProvider(reservation.id);
      setCancellationNotice(`Reservation ${reservation.bookingReference} cancelled. A full refund has been requested for the guest.`);
      setRevision((value) => value + 1);
    } catch (failure) {
      setCancellationError(dashboardMessage(failure));
    } finally {
      setCancellingReservationId(undefined);
    }
  }
  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    async function load() {
      try {
        if (kind === "airline") {
          const result = await listFlightBookings(
            selection!.id,
            { page: requestPage, limit: 10, status: selection!.status },
            controller.signal,
          );
          if (!controller.signal.aborted) {
            setFlight(result);
            setHotel(undefined);
            setError("");
          }
        } else {
          const result = await listHotelReservations(
            selection!.id,
            controller.signal,
          );
          if (!controller.signal.aborted) {
            setHotel(result);
            setFlight(undefined);
            setError("");
          }
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(dashboardMessage(failure));
          setFlight(undefined);
          setHotel(undefined);
          session.failure(failure);
        }
      } finally {
        if (!controller.signal.aborted) {
          submitting.current = false;
          setCompleted(requestKey);
        }
      }
    }
    void load();
    return () => controller.abort();
    // The component is remounted when the server-verified account/role changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, selection, requestPage, revision]);
  return (
    <section className="space-y-5">
      <FeedbackMessage
        tone="info"
        title="Provider assignment is checked by the backend"
      >
        {kind === "airline"
          ? "Choose one of your assigned airline's flights. The backend verifies the flight belongs to your assignment before returning any bookings or passengers."
          : "Reservations are loaded for the hotel assigned to your signed-in account. The backend verifies the assignment."}{" "}
        IDs are submitted only from the selected resource and are not saved in browser storage.
      </FeedbackMessage>
      <form
        className="grid gap-4 sm:grid-cols-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (submitting.current || busy) return;
          const values = formValues(event.currentTarget);
          try {
            setSelectionError("");
            const id = kind === "hotel" ? assignedProviderId ?? "" : values.id;
            if (!id) {
              const message = kind === "hotel" ? "No hotel is assigned to this account." : "Choose one of your assigned flights.";
              if (kind === "airline") setSelectionError(message);
              else setError(message);
              return;
            }
            submitting.current = true;
            setSelection((previous) => ({
              id,
              status: values.status || undefined,
              request: (previous?.request ?? 0) + 1,
            }));
            setPage(1);
            setError("");
          } catch (failure) {
            setError(dashboardMessage(failure));
          }
        }}
      >
        {kind === "airline" ? <Combobox id="provider-flight-target" label="Assigned flight" name="id" value={selectedFlightId} onChange={(value) => { setSelectedFlightId(value); setSelectionError(""); }} options={myFlights.map((item) => ({ value: item.id, label: `${item.flightNumber} · ${item.departureAirport} to ${item.arrivalAirport}`, description: item.status }))} required error={selectionError} loading={!myFlights.length && !flightsError} loadError={flightsError} placeholder="Choose a flight" searchPlaceholder="Search your flights" /> : <p className="text-sm text-muted">Assigned hotel: selected from your account.</p>}
        {kind === "airline" && (
          <Select
            label="Flight booking status"
            name="status"
            options={["", "Confirmed", "Cancelled", "Completed"]}
          />
        )}
        <div className="flex justify-end sm:col-span-3"><Button type="submit" disabled={busy}>
          Load {kind === "airline" ? "flight bookings" : "hotel reservations"}
        </Button></div>
      </form>
      {busy && <p role="status">Loading provider records…</p>}
      {!busy && error && (
        <FeedbackMessage
          tone="error"
          title="Provider records unavailable"
          action={
            selection && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  if (!submitting.current) {
                    submitting.current = true;
                    setRevision((value) => value + 1);
                  }
                }}
              >
                Retry
              </Button>
            )
          }
        >
          {error}
        </FeedbackMessage>
      )}
      {!busy && flight && (
        <>
          <h2 className="text-xl font-semibold">
            {flight.flight.flightNumber} · {flight.flight.departureAirport} to{" "}
            {flight.flight.arrivalAirport}
          </h2>
          <Button variant="outline" onClick={() => void downloadPassengerList()} isLoading={downloadingCsv}>
            Download passenger list (CSV)
          </Button>
          {csvError && <FeedbackMessage tone="error" title="Passenger list unavailable">{csvError}</FeedbackMessage>}
          <Link
            className="inline-block rounded text-blue-700 underline focus:ring-2 focus:ring-blue-600 dark:text-blue-300"
            href={`/flights/${flight.flight.flightId}`}
          >
            View existing flight details
          </Link>
          <p>
            {flight.flight.status} · {flight.total} bookings matching the
            current filter
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {flight.cabins.map((cabin) => (
              <p
                key={cabin.cabinId}
                className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-700"
              >
                {cabin.type}: {cabin.seatsRemaining} seats remaining
              </p>
            ))}
          </div>
          {flight.items.length ? (
            <Table
              headers={[
                "Booking",
                "Status",
                "Cabin / segment",
                "Passengers / seat",
              ]}
            >
              {flight.items.map((booking) => (
                <tr key={booking.bookingId}>
                  <Cell>{booking.bookingReference || booking.bookingId}</Cell>
                  <Cell>{booking.status}</Cell>
                  <Cell>
                    {booking.cabin.type} / {booking.segment}
                  </Cell>
                  <Cell>
                    <ul>
                      {booking.passengers.map((passenger, index) => (
                        <li key={`${passenger.passengerId}-${index}`}>
                          {passenger.firstName} {passenger.lastName} ·{" "}
                          {passenger.seatId || "No seat assigned"}
                        </li>
                      ))}
                    </ul>
                  </Cell>
                </tr>
              ))}
            </Table>
          ) : (
            <FeedbackMessage tone="info" title="No matching flight bookings" />
          )}
          <Pager
            page={flight.page}
            totalPages={flight.totalPages}
            total={flight.total}
            busy={busy}
            onPage={setPage}
          />
        </>
      )}
      {!busy && hotel && (
        <>
          {cancellationNotice && <FeedbackMessage tone="success" title="Reservation cancelled">{cancellationNotice}</FeedbackMessage>}
          {cancellationError && <FeedbackMessage tone="error" title="Cancellation failed">{cancellationError}</FeedbackMessage>}
          <h2 className="text-xl font-semibold">Assigned hotel reservations</h2>
          <p>
            {hotel.items.length} reservations returned; showing page {page} of {Math.max(1, Math.ceil(hotel.items.length / 10))}
          </p>
          {hotel.items.length ? (
            <Table
              headers={["Reservation", "Guest", "Status", "Stay", "Rooms & guests", "Actions"]}
            >
              {hotel.items.slice((page - 1) * 10, page * 10).map((reservation) => (
                <tr key={reservation.id}>
                  <Cell>{reservation.bookingReference}</Cell>
                  <Cell>{reservation.guestName ?? "Guest details unavailable"}</Cell>
                  <Cell>{reservation.status}</Cell>
                  <Cell>
                    {reservation.checkIn} – {reservation.checkOut}
                  </Cell>
                  <Cell>
                    <ul>
                      {reservation.rooms.map((room, index) => (
                        <li key={`${room.roomId}-${index}`}>
                          {room.name} · {room.adults} adults ·{" "}
                          {room.children.length} children
                          {room.children.length > 0
                            ? ` (ages ${room.children.join(", ")})`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  </Cell>
                  <Cell>
                    {reservation.status === "Confirmed" ? (
                      <Button
                        variant="danger"
                        disabled={!!cancellingReservationId}
                        isLoading={cancellingReservationId === reservation.id}
                        onClick={() => void cancelHotelReservation(reservation)}
                      >
                        Cancel · full refund
                      </Button>
                    ) : <span className="text-sm text-muted">No action</span>}
                  </Cell>
                </tr>
              ))}
            </Table>
          ) : (
            <FeedbackMessage tone="info" title="No hotel reservations" />
          )}
          {hotel.items.length > 0 && (
            <Pager
              page={Math.min(page, Math.max(1, Math.ceil(hotel.items.length / 10)))}
              totalPages={Math.max(1, Math.ceil(hotel.items.length / 10))}
              total={hotel.items.length}
              busy={busy}
              onPage={setPage}
            />
          )}
          {selection && (
            <Link
              className="inline-block rounded-lg text-blue-700 underline focus:ring-2 focus:ring-blue-600 dark:text-blue-300"
              href={`/hotels/${selection.id}`}
            >
              View existing hotel details
            </Link>
          )}
          <p className="text-sm text-zinc-500">
            You can cancel confirmed reservations for your assigned hotel. Each cancellation requests a full guest refund.
          </p>
        </>
      )}
    </section>
  );
}
