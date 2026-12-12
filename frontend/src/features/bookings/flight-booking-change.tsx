'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { TextField } from '../../components/ui/text-field';
import { changeFlightBooking, type FlightBookingRecord, type FlightChangeResponse } from '../../lib/api/flight-bookings';
import { searchFlights, isRoundTripResponse, getFlightDetails } from '../../lib/api/flights';
import { env } from '../../lib/config/env';
import type { FlightSearchResult } from '../../types/flights';
import { formatMinorUnits } from '../../lib/utils/flight-format';

let stripePromise: ReturnType<typeof loadStripe> | null = null;
function stripeClient() {
  if (!/^pk_test_[a-zA-Z0-9]+$/.test(env.stripePublishableKey)) return null;
  stripePromise ??= loadStripe(env.stripePublishableKey);
  return stripePromise;
}

export function FlightBookingChange({ booking, timeZones, onChanged }: { booking: FlightBookingRecord; timeZones: Readonly<Record<string, string>>; onChanged: () => void }) {
  const outbound = booking.segments.find((segment) => segment.direction === 'outbound');
  const returnSegment = booking.segments.find((segment) => segment.direction === 'return');
  const [direction, setDirection] = useState<'outbound' | 'return'>('outbound');
  const [date, setDate] = useState(outbound ? localDate(outbound.flight.departureTime, timeZones[outbound.flight.departureAirport] ?? 'UTC') : '');
  const [results, setResults] = useState<FlightSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [selected, setSelected] = useState<{ flightId: string; cabinId: string } | null>(null);
  const [change, setChange] = useState<FlightChangeResponse | null>(null);
  const [originalCabinPrice, setOriginalCabinPrice] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const currentSegment = direction === 'return' ? returnSegment : outbound;
  const currentSegmentFlightId = currentSegment?.flight.id;
  const currentSegmentCabinId = currentSegment?.cabin.id;
  const seatCount = booking.seats ?? booking.passengers.length;

  useEffect(() => {
    if (!currentSegmentFlightId || !currentSegmentCabinId || booking.status !== 'Confirmed') return;
    let active = true;
    getFlightDetails(currentSegmentFlightId).then((result) => {
      if (!active) return;
      if (result.status !== 'found') { setError('The current booking fare could not be checked. Refresh the booking before requesting a change.'); return; }
      const cabin = result.flight.cabins.find((entry) => entry.cabinId === currentSegmentCabinId);
      if (cabin) setOriginalCabinPrice(cabin.price);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [booking.status, currentSegmentCabinId, currentSegmentFlightId]);

  if (booking.status !== 'Confirmed') return null;
  if (!outbound || !currentSegment) return null;
  const activeSegment = currentSegment;

  async function findOptions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setResults([]); setSelected(null); setChange(null); setHasSearched(false); setBusy(true);
    try {
      const response = await searchFlights({ tripType: 'one-way', departureAirport: activeSegment.flight.departureAirport, arrivalAirport: activeSegment.flight.arrivalAirport, departureDate: date, passengers: seatCount, cabinType: activeSegment.cabin.type as FlightSearchResult['cabins'][number]['type'] });
      if (isRoundTripResponse(response)) { setError('Flight options could not be loaded for this booking.'); return; }
      setResults(response.items.filter((flight) => flight.flightId !== activeSegment.flight.id && flight.cabins.some((cabin) => cabin.type === activeSegment.cabin.type && cabin.currency === booking.totalAmount.currency && cabin.availableSeats >= seatCount)));
      setHasSearched(true);
    } catch {
      setHasSearched(true);
      setError('Matching flights could not be loaded. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  async function requestChange() {
    if (!selected) return;
    if (selectedFareDifference === null) { setError('The original fare could not be checked. Refresh the booking before requesting a change.'); return; }
    if (!stripeClient() && selectedFareDifference > 0) { setError('Secure fare-difference payment is unavailable right now. No change was requested.'); return; }
    setBusy(true); setError('');
    try {
      const response = await changeFlightBooking(booking.id, selected.flightId, selected.cabinId, crypto.randomUUID(), direction);
      if (response.clientSecret) setChange(response);
      else { setChange(response); if (response.status === 'Applied') onChanged(); }
    } catch (cause) {
      const status = (cause as { statusCode?: number })?.statusCode;
      setError(status === 409 ? 'This booking or replacement flight is no longer eligible. Search again for current availability.' : 'The flight change could not be started. Try again.');
    } finally { setBusy(false); }
  }

  const chosenFlight = results.find((flight) => flight.flightId === selected?.flightId);
  const chosenCabin = chosenFlight?.cabins.find((cabin) => cabin.cabinId === selected?.cabinId);
  const selectedFareDifference = chosenCabin && originalCabinPrice !== null ? (chosenCabin.price - originalCabinPrice) * seatCount : null;

  return <Card title="Change this flight" subtitle="Choose another scheduled flight on the same route and cabin. Current availability and fare are checked again when you request the change.">
    {booking.tripType === 'round-trip' && <fieldset className="mb-4 grid gap-2"><legend className="text-sm font-medium">Choose which part of your round trip to change</legend><div className="flex flex-wrap gap-3">{(['outbound', 'return'] as const).map((segmentDirection) => <label key={segmentDirection} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line px-3"><input type="radio" name={`change-flight-direction-${booking.id}`} value={segmentDirection} checked={direction === segmentDirection} onChange={() => { const nextSegment = booking.segments.find((segment) => segment.direction === segmentDirection); if (nextSegment) setDate(localDate(nextSegment.flight.departureTime, timeZones[nextSegment.flight.departureAirport] ?? 'UTC')); setOriginalCabinPrice(null); setDirection(segmentDirection); setResults([]); setSelected(null); setChange(null); setHasSearched(false); setError(''); }} />{segmentDirection === 'outbound' ? 'Outbound flight' : 'Return flight'}</label>)}</div></fieldset>}
    {error && <FeedbackMessage tone="error" title="Flight change needs attention">{error}</FeedbackMessage>}
    <form onSubmit={findOptions} className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end"><TextField id={`change-flight-date-${booking.id}`} label="New departure date" type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setDate(event.target.value)} required /><Button type="submit" isLoading={busy}>Find matching flights</Button></form>
    {results.length === 0 && !busy && <p className="mt-4 text-sm text-muted">{hasSearched ? 'No matching flights are available for that date and passenger count.' : 'Search for available options on the same route.'}</p>}
    {results.length > 0 && <div className="mt-5 grid gap-3">{results.map((flight) => flight.cabins.filter((cabin) => cabin.type === activeSegment.cabin.type && cabin.currency === booking.totalAmount.currency && cabin.availableSeats >= seatCount).map((cabin) => <label key={`${flight.flightId}-${cabin.cabinId}`} className="flex cursor-pointer items-start gap-3 rounded-control border border-line p-4"><input type="radio" name={`change-flight-${booking.id}`} checked={selected?.flightId === flight.flightId && selected.cabinId === cabin.cabinId} onChange={() => setSelected({ flightId: flight.flightId, cabinId: cabin.cabinId })} className="mt-1" /><span className="grid gap-1"><strong>{flight.flightNumber} · {flight.airline.name}</strong><span className="text-sm text-muted">{flight.departureAirport} → {flight.arrivalAirport} · {flight.departureLocalTime}</span><span className="text-sm">{cabin.type} · {formatMinorUnits(cabin.price, cabin.currency)} per passenger</span></span></label>))}</div>}
    {selected && chosenCabin && <div className="mt-4 grid gap-3"><p className="text-sm">{selectedFareDifference === null ? 'Checking the current booking fare…' : selectedFareDifference > 0 ? `Fare difference: ${formatMinorUnits(selectedFareDifference, chosenCabin.currency)} to pay.` : selectedFareDifference < 0 ? `Fare difference: ${formatMinorUnits(Math.abs(selectedFareDifference), chosenCabin.currency)} refund requested.` : 'There is no fare difference.'}</p><Button disabled={selectedFareDifference === null} onClick={() => void requestChange()} isLoading={busy}>Request flight change</Button></div>}
    {change?.clientSecret && stripeClient() && <Elements stripe={stripeClient()} options={{ clientSecret: change.clientSecret, appearance: { theme: 'stripe' } }}><FareDifferencePayment amount={change.amountDifference} currency={change.currency} onPaid={() => setChange({ ...change!, clientSecret: null })} /></Elements>}
    {change && !change.clientSecret && change.amountDifference > 0 && <FeedbackMessage tone="info" title="Payment submitted">Stripe is confirming the fare difference. The booking changes after WAYORA receives payment confirmation. Check the booking status before retrying.</FeedbackMessage>}
    {change?.status === 'Applied' && change.amountDifference <= 0 && <FeedbackMessage tone="success" title="Flight changed">Your replacement flight is confirmed. Any fare refund will be processed through the usual refund flow.</FeedbackMessage>}
    {change && <Button variant="outline" className="mt-4" onClick={onChanged}>Refresh booking status</Button>}
  </Card>;
}

function localDate(instant: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(instant));
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

function FareDifferencePayment({ amount, currency, onPaid }: { amount: number; currency: string; onPaid: () => void }) {
  const stripe = useStripe(); const elements = useElements(); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  async function pay(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (!stripe || !elements) return; setBusy(true); setError(''); try { const result = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: window.location.href } }); if (result.error) setError('Payment was not completed. Check your card details or try another card.'); else onPaid(); } catch { setError('Payment confirmation is taking longer than expected. Check booking status before trying again.'); } finally { setBusy(false); } }
  return <div className="mt-5 grid gap-3 rounded-control border border-line p-4"><h3 className="font-semibold">Pay fare difference · {formatMinorUnits(amount, currency)}</h3><form onSubmit={pay} className="grid gap-4"><PaymentElement />{error && <FeedbackMessage tone="error" title="Payment needs attention">{error}</FeedbackMessage>}<Button type="submit" isLoading={busy} disabled={!stripe || !elements}>Pay securely</Button></form></div>;
}
