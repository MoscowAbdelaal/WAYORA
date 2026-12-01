import { notFound } from "next/navigation";
import { PaymentCheckout } from "../../../../../features/bookings/payment-checkout";
import { TravelerAccess } from "../../../../../features/hotels/traveler-access";

export default async function PaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string; id: string }>;
  searchParams: Promise<{ payment?: string | string[]; payment_intent?: string | string[]; verify?: string | string[] }>;
}) {
  const { type, id } = await params;
  if ((type !== "flight" && type !== "hotel") || !/^[a-f0-9]{24}$/i.test(id))
    notFound();
  const checkout = <PaymentCheckout key={`${type}/${id}`} bookingType={type} bookingId={id} />;
  if (type === "flight") return checkout;
  const query = await searchParams;
  const payment = typeof query.payment === "string" && /^[a-f0-9]{24}$/i.test(query.payment) ? query.payment : undefined;
  const path = `/bookings/hotel/${id}/payment`;
  const verifying = query.payment_intent || query.verify === "1";
  const returnTo = payment ? `${path}?payment=${payment}${verifying ? "&verify=1" : ""}` : path;
  return <TravelerAccess returnTo={returnTo} requireVerifiedEmail>{checkout}</TravelerAccess>;
}
