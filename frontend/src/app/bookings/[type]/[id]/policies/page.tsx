import { notFound } from "next/navigation";
import { BookingPaymentPolicyReview } from "../../../../../features/bookings/provider-policy-review";

export default async function BookingPoliciesPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if (type !== "flight" && type !== "hotel") notFound();
  return (
    <BookingPaymentPolicyReview
      key={`${type}/${id}`}
      bookingType={type}
      bookingId={id}
    />
  );
}
