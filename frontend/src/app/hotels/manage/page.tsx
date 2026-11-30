'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Container } from '../../../components/layout/container';
import { PageHeader } from '../../../components/layout/page-header';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { HotelManager } from '../../../features/hotels/hotel-manager';
import { apiErrorText } from '../../../lib/api/errors';
import { Spinner } from '../../../components/ui/spinner';
import { getCurrentUser, type CurrentUser } from '../../../lib/api/session';

/**
 * Hotel moderator property screen. The hotel id is the assignment on the signed-in account.
 * A hotel id in the address is ignored. The hotel service still rejects a change it does not authorize.
 *
 * The session is read in the browser: the httpOnly cookie is sent by the browser to GET /api/auth/me (ACC-19),
 * while a Server Component request carries no cookie and always looked signed out.
 */
export default function ManageHotelPage() {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; user: CurrentUser | null }>({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((user) => {
        if (!cancelled) setState({ status: 'ready', user });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', error });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'loading') {
    return <div className="flex justify-center py-16"><Spinner label="Checking your session…" /></div>;
  }
  if (state.status === 'error') {
    const error = state.error;
    return (
      <Container className="py-8">
        <FeedbackMessage tone="error" title="Your account could not be loaded">
          {apiErrorText(error)}
        </FeedbackMessage>
      </Container>
    );
  }

  const { user } = state;
  if (!user) {
    return (
      <Container className="py-8">
        <PageHeader title="Your hotel" description="Sign in with the hotel moderator account that was assigned a property." />
        <FeedbackMessage tone="info" title="Sign in required" action={<Link href="/hotels/search" className="text-sm font-medium underline">Search hotels instead</Link>}>
          Hotel and room changes are available after you sign in. This screen does not accept a hotel id from the address.
        </FeedbackMessage>
      </Container>
    );
  }

  if (user.role !== 'Hotel Moderator') {
    return (
      <Container className="py-8">
        <FeedbackMessage tone="error" title="You cannot manage a hotel">
          Only a hotel moderator can open the assigned property. Your role is {user.role}.
        </FeedbackMessage>
      </Container>
    );
  }

  if (!user.assignedProviderId) {
    return (
      <Container className="py-8">
        <FeedbackMessage tone="error" title="No hotel is assigned to this account">
          An administrator has to assign a hotel before rooms can be managed. Choosing a hotel id here would not grant access.
        </FeedbackMessage>
      </Container>
    );
  }

  return <HotelManager hotelId={user.assignedProviderId} />;
}
