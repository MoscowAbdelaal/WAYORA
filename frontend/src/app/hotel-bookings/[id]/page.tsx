import { notFound } from "next/navigation";
import { HotelReservationDetails } from "../../../features/hotels/reservation-records";

export default async function HotelReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{24}$/i.test(id)) notFound();
  return <HotelReservationDetails id={id} />;
}
