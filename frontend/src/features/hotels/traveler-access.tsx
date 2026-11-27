"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useAuth } from "../../components/auth/auth-provider";
import { ProtectedRoute } from "../../components/auth/protected-route";
import { ReservationAlert, ReservationPage, textLink } from "./reservation-ui";

export function TravelerAccess({ children, returnTo, requireVerifiedEmail }: {
  children: ReactNode | ((accountId: string) => ReactNode);
  returnTo?: string;
  requireVerifiedEmail?: boolean;
}) {
  const { user } = useAuth();
  return (
    <ProtectedRoute returnTo={returnTo}>
      {user && (user.mustChangePassword ? (
        <ReservationPage title="Hotel reservations">
          <ReservationAlert>Update your password before managing reservations.</ReservationAlert>
          <Link href="/account?changePassword=1" className={textLink}>Update password</Link>
        </ReservationPage>
      ) : user.role !== "Registered User" ? (
        <ReservationPage title="Hotel reservations">
          <ReservationAlert>Hotel reservations are available to traveler accounts.</ReservationAlert>
        </ReservationPage>
      ) : requireVerifiedEmail && user.emailVerified === false ? (
        <ReservationPage title="Verify your email">
          <p>Use the verification link in your inbox, then reload this page to continue your reservation.</p>
        </ReservationPage>
      ) : typeof children === "function" ? children(user.id) : children)}
    </ProtectedRoute>
  );
}
