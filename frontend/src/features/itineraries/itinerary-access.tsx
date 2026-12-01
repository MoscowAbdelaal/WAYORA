'use client';

import type { ReactNode } from 'react';
import { useAuth } from '../../components/auth/auth-provider';
import { ProtectedRoute } from '../../components/auth/protected-route';
import { canRoleAccessPath } from '../../lib/config/route-access';
import { Container } from '../../components/layout/container';
import { FeedbackMessage } from '../../components/ui/feedback-message';

export function ItineraryAccess({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <ProtectedRoute>{user && !canRoleAccessPath(user, '/itineraries') ? <Container className="py-10"><FeedbackMessage tone="error" title="Itineraries are not available to this role">Personal itineraries are available to traveler accounts.</FeedbackMessage></Container> : children}</ProtectedRoute>;
}
