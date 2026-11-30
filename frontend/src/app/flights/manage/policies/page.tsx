import type { Metadata } from 'next';
import { AirlinePolicies } from '../../../../features/flights/manage/airline-policies';
import { ModeratorGate } from '../../../../features/flights/manage/moderator-gate';

export const metadata: Metadata = { title: 'Airline policies | WAYORA', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** FLT-08 default extra baggage and FLT-09 cancellation tiers of the moderator's airline. */
export default function AirlinePoliciesPage() {
  return <ModeratorGate><AirlinePolicies /></ModeratorGate>;
}
