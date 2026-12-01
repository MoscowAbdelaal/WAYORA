"use client";

import type { ReactNode } from "react";
import { useAuth } from "../../components/auth/auth-provider";
import { ProtectedRoute } from "../../components/auth/protected-route";
import { ReservationAlert, ReservationPage } from "./reservation-ui";
import { canRoleAccessPath, routeRequiresVerifiedEmail } from "../../lib/config/route-access";

export function TravelerAccess({ children, returnTo, requireVerifiedEmail }: {
  children: ReactNode | ((accountId: string) => ReactNode);
  returnTo?: string;
  requireVerifiedEmail?: boolean;
}) {
  const { user } = useAuth();
  const target = returnTo?.split(/[?#]/, 1)[0] ?? "/hotel-bookings";
  return (
    <ProtectedRoute returnTo={returnTo}>
      {user && (!canRoleAccessPath(user, target) ? (
        <ReservationPage title="Hotel reservations">
          <ReservationAlert>Hotel reservations are available to traveler accounts.</ReservationAlert>
        </ReservationPage>
      ) : requireVerifiedEmail && routeRequiresVerifiedEmail(target) && user.emailVerified === false ? (
        <ReservationPage title="Verify your email">
          <p>Use the verification link in your inbox, then reload this page to continue your reservation.</p>
        </ReservationPage>
      ) : typeof children === "function" ? children(user.id) : children)}
    </ProtectedRoute>
  );
}
