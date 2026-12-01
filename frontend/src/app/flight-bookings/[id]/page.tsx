import { notFound } from "next/navigation";
import { FlightBookingDetails } from "../../../features/bookings/flight-booking-records";
export default async function FlightBookingDetailsPage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; if (!/^[a-f0-9]{24}$/i.test(id)) notFound(); return <FlightBookingDetails id={id} />; }
