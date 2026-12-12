export const staffRoles = [
  "Administrator",
  "Airline Moderator",
  "Hotel Moderator",
] as const;
export type StaffRole = (typeof staffRoles)[number];
export interface DashboardUser {
  id: string;
  name: string;
  role: string;
  mustChangePassword: boolean;
  assignedProviderId?: string | null;
}
export type DashboardSection =
  | "overview"
  | "accounts"
  | "providers"
  | "moderators"
  | "bookings"
  | "reports"
  | "moderation"
  | "audit"
  | "flight-bookings"
  | "hotel-reservations";
export interface PageInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
export interface AccountRow {
  name: string;
  email: string;
  role: string;
  status: string;
  registrationDate: string;
}
export interface BookingRow {
  bookingType: "flight" | "hotel";
  bookingReference: string;
  user: { id: string; name: string };
  provider: { id: string; name: string };
  dates: { startDate: string; endDate: string };
  amount: { value: number; currency: string };
  status: string;
}
export interface BookingAnalytics {
  period: { dateFrom: string; dateTo: string };
  providers: Array<{
    bookingType: "flight" | "hotel";
    providerId: string;
    providerName: string | null;
    bookingCount: number;
    revenue: { value: number; currency: string };
  }>;
}
export interface ReportRow {
  id: string;
  reporterId: string;
  contentType: string;
  contentId: string;
  reason: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  resolutionAction?: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
}
export interface AuditRow {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  occurredAt: string;
}
export interface ModeratorInput {
  name: string;
  email: string;
  role: "Hotel Moderator" | "Airline Moderator";
  providerId: string;
  temporaryPassword: string;
}
export interface ModeratorCreated {
  id: string;
  name: string;
  role: string;
  assignedProviderId: string;
  mustChangePassword: boolean;
}
export interface AdminSelectionOptions {
  accounts: Array<{ id: string; name: string; email: string; role: string; status: string }>;
  airlines: Array<{ id: string; name: string; code: string; status: string }>;
  hotels: Array<{ id: string; name: string; cityId: string; cityName: string | null; countryCode: string; status: string }>;
}
export interface FlightManifest {
  flight: {
    flightId: string;
    flightNumber: string;
    departureAirport: string;
    arrivalAirport: string;
    departureLocalDate: string;
    status: string;
  };
  cabins: { cabinId: string; type: string; seatsRemaining: number }[];
  items: {
    bookingId: string;
    bookingReference: string | null;
    status: string;
    seats: number;
    segment: string;
    cabin: { type: string };
    passengers: {
      passengerId: string;
      firstName: string;
      lastName: string;
      seatId: string | null;
    }[];
  }[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
export interface HotelReservations {
  items: {
    id: string;
    bookingReference: string;
    guestName: string | null;
    status: string;
    checkIn: string;
    checkOut: string;
    rooms: {
      roomId: string;
      name: string;
      adults: number;
      children: number[];
    }[];
  }[];
}
