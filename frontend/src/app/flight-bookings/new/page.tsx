import { notFound } from "next/navigation";
import { PassengerDetails } from "../../../features/bookings/passenger-details";
import { ProtectedRoute } from "../../../components/auth/protected-route";

export default async function NewFlightBookingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const one = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
  const tripType = one(query.tripType);
  const flightId = one(query.flightId), cabinId = one(query.cabinId);
  const count = Number(one(query.passengers));
  const returnFlightId = one(query.returnFlightId), returnCabinId = one(query.returnCabinId);
  if ((tripType !== "one-way" && tripType !== "round-trip") || !flightId || !cabinId || !Number.isInteger(count) || count < 1 || count > 9 || (tripType === "round-trip" && (!returnFlightId || !returnCabinId))) notFound();
  return <ProtectedRoute><PassengerDetails selection={{ tripType, flightId, cabinId, passengers: count, ...(tripType === "round-trip" ? { returnFlightId, returnCabinId } : {}) }} /></ProtectedRoute>;
}
