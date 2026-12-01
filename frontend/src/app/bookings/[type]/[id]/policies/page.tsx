import { notFound } from "next/navigation";
import { BookingPaymentPolicyReview } from "../../../../../features/bookings/provider-policy-review";
import { HotelPolicyCheckout } from "../../../../../features/hotels/hotel-policy-checkout";

export default async function BookingPoliciesPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if (type !== "flight" && type !== "hotel") notFound();
  if (type === "hotel") {
    if (!/^[a-f0-9]{24}$/i.test(id)) notFound();
    return <HotelPolicyCheckout id={id} />;
  }
  return (
    <BookingPaymentPolicyReview
      key={`${type}/${id}`}
      bookingType={type}
      bookingId={id}
    />
  );
}
