"use client";

import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { SelectField } from '../../components/ui/select-field';
import { Spinner } from '../../components/ui/spinner';
import { apiErrorText } from '../../lib/api/errors';
import { getFlightSeatMap } from '../../lib/api/flights';
import { selectFlightBookingSeat, type FlightBookingRecord } from '../../lib/api/flight-bookings';
import type { FlightSeatMap } from '../../types/flights';

type Direction = 'outbound' | 'return';
type Props = { booking: FlightBookingRecord; onChanged: () => void };

export function FlightSeatSelection({ booking, onChanged }: Props) {
  const directions = booking.segments.map((segment) => segment.direction);
  const [direction, setDirection] = useState<Direction>(directions[0] ?? 'outbound');
  const [selectedPassenger, setSelectedPassenger] = useState(booking.passengers[0]?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [mapAttempt, setMapAttempt] = useState(0);
  const [selections, setSelections] = useState<Record<string, string>>(() => Object.fromEntries(
    booking.passengers.flatMap((passenger) => (passenger.seats ?? []).map((seat) => [`${passenger.id}:${seat.direction}`, seat.seatId])),
  ));
  const segment = booking.segments.find((item) => item.direction === direction) ?? booking.segments[0];
  const passengerSeatKey = `${selectedPassenger}:${direction}`;
  const assignedSeat = selections[passengerSeatKey];

  async function chooseSeat(seatId: string) {
    if (saving || !selectedPassenger || !segment) return;
    setSaving(true);
    setFailure('');
    setNotice('');
    try {
      await selectFlightBookingSeat(booking.id, selectedPassenger, seatId, direction);
      setSelections((current) => ({ ...current, [passengerSeatKey]: seatId }));
      setNotice(`Seat ${seatId} saved for ${direction === 'outbound' ? 'the outbound flight' : 'the return flight'}.`);
      onChanged();
    } catch (error) {
      setFailure(apiErrorText(error, 'That seat could not be selected. Choose another available seat.'));
      setMapAttempt((attempt) => attempt + 1);
    } finally {
      setSaving(false);
    }
  }

  if (!segment) return null;

  return (
    <section aria-labelledby="flight-seat-heading" className="space-y-4 rounded-card border border-line p-4">
      <div>
        <h3 id="flight-seat-heading" className="text-lg font-semibold">Choose seats</h3>
        <p className="text-sm text-muted">Seat availability is checked again when you save.</p>
      </div>
      {directions.length > 1 && <div className="flex flex-wrap gap-2" aria-label="Flight segment">
        {directions.map((item) => <Button key={item} variant={item === direction ? 'primary' : 'outline'} size="sm" aria-pressed={item === direction} onClick={() => { setDirection(item); setFailure(''); setNotice(''); }}>
          {item === 'outbound' ? 'Outbound flight' : 'Return flight'}
        </Button>)}
      </div>}
      <SelectField id={`seat-passenger-${booking.id}`} label="Passenger" options={booking.passengers.map((passenger) => ({ value: passenger.id, label: `${passenger.firstName} ${passenger.lastName}` }))} value={selectedPassenger} onChange={setSelectedPassenger} placeholder="Choose a passenger" searchPlaceholder="Find a passenger" />
      {assignedSeat && <p className="text-sm">Current seat: <strong>{assignedSeat}</strong></p>}
      {failure && <FeedbackMessage tone="error" title="Seat selection needs attention">{failure}</FeedbackMessage>}
      {notice && <FeedbackMessage tone="success" title="Seat saved">{notice}</FeedbackMessage>}
      <FlightSeatMapPanel key={`${segment.flight.id}-${mapAttempt}`} flightId={segment.flight.id} cabinId={segment.cabin.id} cabinType={segment.cabin.type} direction={direction} assignedSeat={assignedSeat} saving={saving} onChoose={chooseSeat} onRetry={() => setMapAttempt((attempt) => attempt + 1)} />
    </section>
  );
}

function FlightSeatMapPanel({
  flightId,
  cabinId,
  cabinType,
  direction,
  assignedSeat,
  saving,
  onChoose,
  onRetry,
}: {
  flightId: string;
  cabinId: string;
  cabinType: string;
  direction: Direction;
  assignedSeat?: string;
  saving: boolean;
  onChoose: (seatId: string) => void;
  onRetry: () => void;
}) {
  const [seatMap, setSeatMap] = useState<FlightSeatMap>();
  const [failure, setFailure] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    void getFlightSeatMap(flightId, controller.signal).then(
      (map) => { if (!controller.signal.aborted) setSeatMap(map); },
      (error) => { if (!controller.signal.aborted) setFailure(apiErrorText(error, 'Seat availability could not be loaded. Try again.')); },
    ).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [flightId]);

  const cabin = seatMap?.cabins.find((item) => item.cabinId === cabinId);
  if (loading) return <Spinner label="Loading available seats…" />;
  if (failure) return <FeedbackMessage tone="error" title="Seat map unavailable">{failure}<Button size="sm" variant="outline" onClick={onRetry}>Reload seats</Button></FeedbackMessage>;
  if (!cabin) return <FeedbackMessage tone="info" title="Seat map unavailable">No seat map is configured for this cabin.</FeedbackMessage>;

  return <>
    <p className="text-sm font-medium">{cabinType} cabin · {direction === 'outbound' ? 'Outbound' : 'Return'}</p>
    <div className="overflow-x-auto pb-2">
      <div role="group" aria-label={`${cabin.type} seats`} className="mx-auto grid w-max gap-2 p-2" style={{ gridTemplateColumns: `repeat(${cabin.seatLetters.length}, minmax(2.75rem, 1fr))` }}>
        {cabin.seats.map((seat) => {
          const current = seat.seatId === assignedSeat;
          return <button key={seat.seatId} type="button" aria-label={`${seat.seatId}, ${current ? 'your current seat' : seat.available ? 'available' : 'unavailable'}`} aria-pressed={current} disabled={saving || (!seat.available && !current)} onClick={() => onChoose(seat.seatId)} className={`min-h-11 min-w-11 rounded-md border px-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50 ${current ? 'border-brand bg-brand text-white dark:text-background' : seat.available ? 'border-line bg-surface hover:bg-surface-muted' : 'border-line bg-surface-muted text-muted'}`}>
            {seat.seatId}
          </button>;
        })}
      </div>
    </div>
    <p className="text-xs text-muted">Unavailable seats are disabled. Selecting a new seat releases your previous seat on this flight.</p>
  </>;
}
