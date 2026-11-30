'use client';

import { useState } from 'react';
import { ConfirmDialog } from '../../dashboard/shared';
import { Button } from '../../../components/ui/button';
import { Card } from '../../../components/ui/card';
import { cancelFlight } from '../../../lib/api/flight-management';
import type { ManagedFlight } from '../../../types/flights';
import { SectionFeedback, type SectionNotice } from './section-feedback';

export const CANCELLATION_IMPACT =
  'This cannot be undone. The flight will be hidden from search. Every Confirmed booking will be cancelled with a 100% refund, pending seat holds will be released, and affected passengers will receive an in-app notification.';

/**
 * FLT-06 cancellation. Offered only for Scheduled flights (the only status the backend can cancel); the backend
 * still decides, and a 409 (already cancelled, departed, or a competing request) is explained with a refresh.
 */
export function CancelFlight({ flight, onCancelled }: { flight: ManagedFlight; onCancelled: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<SectionNotice>(null);

  async function confirm() {
    setBusy(true);
    try {
      const result = await cancelFlight(flight.id);
      setNotice({
        tone: 'success',
        title: `Flight ${flight.flightNumber} cancelled`,
        body: `${result.cancelledBookings} ${result.cancelledBookings === 1 ? 'booking was' : 'bookings were'} cancelled, ${result.refundsRequested} ${result.refundsRequested === 1 ? 'refund was' : 'refunds were'} requested and ${result.releasedHolds} pending ${result.releasedHolds === 1 ? 'hold was' : 'holds were'} released. ${result.notifications.skippedReason ? `Passengers were not notified: ${result.notifications.skippedReason}` : `${result.notifications.sent} ${result.notifications.sent === 1 ? 'passenger was' : 'passengers were'} notified.`}`,
      });
      onCancelled();
    } catch (error) {
      setNotice({ tone: 'error', error });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <Card title="Cancel flight" subtitle="Cancelling affects every passenger on this flight.">
      <div className="space-y-4">
        {flight.status === 'Scheduled' && (
          <>
            <p className="text-sm text-zinc-700 dark:text-zinc-300">{CANCELLATION_IMPACT}</p>
            <Button variant="danger" onClick={() => setConfirming(true)}>Cancel flight {flight.flightNumber}</Button>
          </>
        )}
        {flight.status !== 'Scheduled' && notice?.tone !== 'success' && (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">Only Scheduled flights can be cancelled. This flight is {flight.status}.</p>
        )}
        <SectionFeedback notice={notice} onRefresh={onCancelled} />
      </div>
      {confirming && (
        <ConfirmDialog
          title={`Cancel flight ${flight.flightNumber}?`}
          description={CANCELLATION_IMPACT}
          busy={busy}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void confirm()}
        />
      )}
    </Card>
  );
}
