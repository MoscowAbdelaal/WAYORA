import { notFound } from "next/navigation";
import { ReserveHotel } from "../../../features/hotels/reserve-hotel";
import { getHotelDetails } from "../../../lib/api/hotels";

export default async function ReserveHotelPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const { hotelId, roomId, checkIn, checkOut, guests, rooms } = query;
  if (typeof hotelId !== "string" || !/^[a-f0-9]{24}$/i.test(hotelId)) notFound();

  const result = await getHotelDetails(hotelId);
  if (result.status === "not-found") notFound();

  return <ReserveHotel hotelId={hotelId} hotelName={result.hotel.name} initialDates={{
    checkIn: typeof checkIn === "string" ? checkIn : "",
    checkOut: typeof checkOut === "string" ? checkOut : "",
  }} preferredRoom={typeof roomId === "string" && /^[a-f0-9]{24}$/i.test(roomId) ? roomId : undefined}
    requestedGuests={positiveCount(guests)} requestedRooms={positiveCount(rooms)} />;
}

function positiveCount(value: string | string[] | undefined) {
  return typeof value === "string" && /^[1-9]\d{0,2}$/.test(value) ? value : undefined;
}
