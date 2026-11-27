import Link from 'next/link';
import { connection } from 'next/server';
import { Container } from '../../../components/layout/container';
import { PageHeader } from '../../../components/layout/page-header';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { HotelManager } from '../../../features/hotels/hotel-manager';
import { apiErrorText } from '../../../lib/api/errors';
import { getCurrentUser } from '../../../lib/api/session';

/**
 * Hotel moderator property screen. The hotel id is the assignment on the signed-in account.
 * A hotel id in the address is ignored. The hotel service still rejects a change it does not authorize.
 */
export default async function ManageHotelPage() {
  await connection();
  let user;
  try {
    user = await getCurrentUser();
  } catch (error) {
    return (
      <Container className="py-8">
        <FeedbackMessage tone="error" title="Your account could not be loaded">
          {apiErrorText(error)}
        </FeedbackMessage>
      </Container>
    );
  }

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
