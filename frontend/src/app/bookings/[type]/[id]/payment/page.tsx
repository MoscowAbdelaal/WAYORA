import { notFound } from "next/navigation";
import { PaymentCheckout } from "../../../../../features/bookings/payment-checkout";

export default async function PaymentPage({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if ((type !== "flight" && type !== "hotel") || !/^[a-f0-9]{24}$/i.test(id))
    notFound();
  return (
    <PaymentCheckout key={`${type}/${id}`} bookingType={type} bookingId={id} />
  );
}
