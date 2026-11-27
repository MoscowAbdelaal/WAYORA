"use client";

import { Button } from "../../components/ui/button";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { ReservationPage } from "../../features/hotels/reservation-ui";

export default function HotelBookingError({ reset }: { error: Error; reset: () => void }) {
  return (
    <ReservationPage title="Hotel reservations">
      <FeedbackMessage tone="error" title="Hotel reservations are temporarily unavailable"
        action={<Button onClick={reset}>Try again</Button>} />
    </ReservationPage>
  );
}
