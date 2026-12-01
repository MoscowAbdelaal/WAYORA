"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "../../components/ui/button";
import { Spinner } from "../../components/ui/spinner";
import { getHotelReservation, type HotelReservation } from "../../lib/api/hotel-reservations";
import { reservationError, reservationPath } from "../../lib/utils/hotel-reservation";
import { BookingPaymentPolicyReview } from "../bookings/provider-policy-review";
import { HoldCountdown, ReservationAlert, ReservationPage, textLink, useHoldSeconds } from "./reservation-ui";
import { TravelerAccess } from "./traveler-access";

export function HotelPolicyCheckout({ id }: { id: string }) {
  return <TravelerAccess requireVerifiedEmail><PolicyCheckout key={id} id={id} /></TravelerAccess>;
}

function PolicyCheckout({ id }: { id: string }) {
  const [record, setRecord] = useState<HotelReservation>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const hold = useHoldSeconds(record?.status === "Pending Payment" ? record.holdExpiresAt : undefined);
  const detailPath = reservationPath(id);

  useEffect(() => {
    const controller = new AbortController();
    void getHotelReservation(id, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setRecord(data); },
      (error) => { if (!controller.signal.aborted) setError(reservationError(error, "We couldn’t load your reservation.")); },
    );
    return () => controller.abort();
  }, [id, attempt]);

  if (record?.status === "Pending Payment" && hold !== undefined && hold > 0) {
    return <BookingPaymentPolicyReview bookingType="hotel" bookingId={id} total={record.totalAmount}
      context={<><Link href={detailPath} className={textLink}>Reservation details</Link><HoldCountdown seconds={hold} /></>} />;
  }

  return (
    <ReservationPage title="Review hotel policies">
      {error ? <>
        <ReservationAlert>{error}</ReservationAlert>
        <Button onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</Button>
      </> : record?.status === "Expired" || hold === 0
        ? <HoldCountdown seconds={0} />
        : record && record.status !== "Pending Payment"
          ? <p role="status">Reservation status {record.status}.</p>
          : <Spinner label="Loading your room hold…" />}
      <Link href={detailPath} className={textLink}>Reservation details</Link>
    </ReservationPage>
  );
}
