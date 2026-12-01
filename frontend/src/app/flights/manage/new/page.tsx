import type { Metadata } from 'next';
import { CreateFlightForm } from '../../../../features/flights/manage/create-flight-form';
import { ModeratorGate } from '../../../../features/flights/manage/moderator-gate';

export const metadata: Metadata = { title: 'Create flight | WAYORA', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** FLT-03 create form. Client Component inside a per-request route; see /flights/manage for the reasoning. */
export default function NewFlightPage() {
  return <ModeratorGate><CreateFlightForm /></ModeratorGate>;
}
