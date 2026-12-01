'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ProtectedRoute } from '../../../components/auth/protected-route';
import { useAuth } from '../../../components/auth/auth-provider';
import { Container } from '../../../components/layout/container';
import { FeedbackMessage } from '../../../components/ui/feedback-message';
import { canRoleAccessPath } from '../../../lib/config/route-access';

/**
 * Frontend guard for the flight-management routes. A guest is sent to login and back (shared ProtectedRoute);
 * other roles see an access-denied state. This only shapes the UI: the backend checks the role, the airline
 * assignment and flight ownership on every request (GEN-13), and those answers are handled by each screen.
 */
export function ModeratorGate({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <ModeratorOnly>{children}</ModeratorOnly>
    </ProtectedRoute>
  );
}

function ModeratorOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  if (!canRoleAccessPath(user, '/flights/manage')) {
    return (
      <Container className="py-10">
        <FeedbackMessage tone="error" title="Access denied" action={<Link href="/flights/search" className="text-sm font-medium underline">Search flights instead</Link>}>
          Flight management is only available to airline moderators. You are signed in as {user.role}.
        </FeedbackMessage>
      </Container>
    );
  }
  if (user.mustChangePassword) {
    return (
      <Container className="py-10">
        <FeedbackMessage tone="info" title="Change your temporary password first" action={<Link href="/account/change-password" className="text-sm font-medium underline">Change password</Link>}>
          Your account was created with a temporary password. Change it before managing flights.
        </FeedbackMessage>
      </Container>
    );
  }
  return <>{children}</>;
}
