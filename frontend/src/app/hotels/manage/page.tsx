'use client';

import { Container } from '../../../components/layout/container';
import { PageHeader } from '../../../components/layout/page-header';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { Spinner } from '../../../components/ui/spinner';
import { useAuth } from '../../../components/auth/auth-provider';
import { canRoleAccessPath } from '../../../lib/config/route-access';
import { HotelManager } from '../../../features/hotels/hotel-manager';

/** Uses the session already restored by AuthProvider; provider assignment comes from /auth/me. */
export default function ManageHotelPage() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex justify-center py-16"><Spinner label="Checking your session…" /></div>;
  if (!user) return <Container className="py-8"><PageHeader title="Your hotel" description="Sign in with the hotel moderator account assigned to a property." /><FeedbackMessage tone="info" title="Sign in required">Hotel and room changes are available after you sign in.</FeedbackMessage></Container>;
  if (!canRoleAccessPath(user, '/hotels/manage')) return <Container className="py-8"><FeedbackMessage tone="error" title="You cannot manage a hotel">Only a hotel moderator can open the assigned property. Your role is {user.role}.</FeedbackMessage></Container>;
  if (!user.assignedProviderId) return <Container className="py-8"><FeedbackMessage tone="error" title="No hotel is assigned to this account">An administrator has to assign a hotel before rooms can be managed. Choosing a hotel id in the address would not grant access.</FeedbackMessage></Container>;
  return <HotelManager hotelId={user.assignedProviderId} />;
}
