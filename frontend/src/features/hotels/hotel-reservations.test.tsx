import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "../../components/auth/auth-provider";
import { getAvailableRooms } from "../../lib/api/hotels";
import {
  cancelHotelReservation, createHotelReservation, getHotelReservation, listHotelReservations,
  deleteHotelReview, quoteHotelCancellation, submitHotelReview, updateHotelReview, type HotelReservation,
} from "../../lib/api/hotel-reservations";
import { ReserveHotel } from "./reserve-hotel";
import { HotelReservationDetails, MyHotelReservations } from "./reservation-records";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/hotel-bookings" }));
vi.mock("../../components/auth/auth-provider", () => ({ useAuth: vi.fn() }));
vi.mock("../../lib/api/hotels", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../lib/api/hotels")>(),
  getAvailableRooms: vi.fn(),
}));
vi.mock("../../lib/api/hotel-reservations", () => ({
  cancelHotelReservation: vi.fn(), createHotelReservation: vi.fn(), getHotelReservation: vi.fn(),
  listHotelReservations: vi.fn(), quoteHotelCancellation: vi.fn(), submitHotelReview: vi.fn(),
  updateHotelReview: vi.fn(), deleteHotelReview: vi.fn(),
}));

const hotelId = "65b01d0a7e1a1f3059c809a0";
const id = "65b01d0a7e1a1f3059c809a1";
const stay = { checkIn: "2099-12-01", checkOut: "2099-12-03", nights: 2 };
const offer = { id: "room-a", name: "Room A", type: "Double", beds: 1, maxOccupancy: 2, pricePerNight: 10000, totalStayPrice: 20000, currency: "EGP" };
const secondOffer = { ...offer, id: "room-b", name: "Room B", maxOccupancy: 3 };

function record(overrides: Partial<HotelReservation> = {}): HotelReservation {
  return {
    ...stay, id, hotelId, bookingReference: "ABCD2345", hotelName: "Nile View",
    status: "Confirmed", holdExpiresAt: new Date(Date.now() + 600_000).toISOString(),
    city: { name: "Cairo" }, country: { name: "Egypt" },
    rooms: [{ ...offer, roomId: "room-a", adults: 1, children: [] }],
    totalAmount: { value: 20000, currency: "EGP" },
    payment: { id: "payment-a", status: "Succeeded" }, ...overrides,
  };
}

const user = { id: "traveler", name: "Traveler", email: "traveler@example.com", role: "Registered User", emailVerified: true };
function authAs(account: typeof user | null) {
  vi.mocked(useAuth).mockReturnValue({
    user: account,
    loading: false,
    loginRedirectPending: false,
    clearLoginRedirectPending: vi.fn(),
    refresh: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
  });
}

function chooseOption(label: string, option: string) {
  fireEvent.focus(screen.getByRole("combobox", { name: label }));
  fireEvent.click(screen.getByRole("option", { name: option }));
}

describe("hotel reservation workflow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    sessionStorage.clear();
    authAs(user);
    vi.mocked(getAvailableRooms).mockResolvedValue({ ...stay, rooms: [offer, secondOffer] });
  });

  it("preserves the hotel handoff for login before reading availability", async () => {
    authAs(null);
    render(<ReserveHotel hotelId={hotelId} hotelName="Nile View" initialDates={stay} preferredRoom="room-a" />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(
      `/login?returnTo=${encodeURIComponent(`/hotel-bookings/new?hotelId=${hotelId}&checkIn=2099-12-01&checkOut=2099-12-03&roomId=room-a`)}`,
    ));
    expect(getAvailableRooms).not.toHaveBeenCalled();
  });

  it("preselects a discovery room and reuses its hold key after an interrupted response", async () => {
    vi.mocked(createHotelReservation).mockRejectedValueOnce({ statusCode: 0 }).mockResolvedValueOnce(record({ status: "Pending Payment" }));
    const props = { hotelId, hotelName: "Nile View", initialDates: stay, preferredRoom: "room-a" };
    const first = render(<ReserveHotel {...props} />);
    expect(await screen.findByRole("checkbox", { name: "Select Room A" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Review stay" }));
    fireEvent.click(screen.getByRole("button", { name: "Hold selected rooms" }));
    expect(await screen.findByText(/Retry the same request/)).toBeInTheDocument();
    first.unmount();

    render(<ReserveHotel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Recover room hold" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(`/hotel-bookings/${id}`));
    expect(vi.mocked(createHotelReservation).mock.calls[1]).toEqual(vi.mocked(createHotelReservation).mock.calls[0]);
    expect(createHotelReservation).toHaveBeenCalledWith({
      hotelId, checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: [{ roomId: "room-a", adults: 1, children: [] }],
    }, expect.any(String));
  });

  it("shows the confirmation page with the persisted reference and all confirmed rooms", async () => {
    vi.mocked(getHotelReservation).mockResolvedValue(record({
      status: "Confirmed",
      rooms: [
        { ...offer, roomId: "room-a", adults: 1, children: [] },
        { ...secondOffer, roomId: "room-b", adults: 2, children: [8] },
      ],
    }));

    render(<HotelReservationDetails id={id} />);

    expect(await screen.findByRole("heading", { name: "Reservation confirmed" })).toBeInTheDocument();
    expect(screen.getByText("ABCD2345")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByText(/Room A/)).toBeInTheDocument();
    expect(screen.getByText(/Room B/)).toBeInTheDocument();
  });

  it("limits guest dropdowns to room occupancy and child ages to 0–17 before a multi-room hold", async () => {
    vi.mocked(createHotelReservation).mockRejectedValue({ statusCode: 409, message: "A selected room overlaps a Confirmed reservation" });
    render(<ReserveHotel hotelId={hotelId} hotelName="Nile View" initialDates={stay} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Room A" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Room B" }));
    expect(screen.getByText(/Each room has its own guest limit/)).toBeInTheDocument();

    chooseOption("Adults in Room A", "2 adults");
    fireEvent.focus(screen.getByRole("combobox", { name: "Children in Room A" }));
    expect(screen.queryByRole("option", { name: "1 child" })).not.toBeInTheDocument();
    chooseOption("Adults in Room A", "1 adult");
    chooseOption("Children in Room A", "1 child");
    fireEvent.focus(screen.getByRole("combobox", { name: "Child 1 age in Room A" }));
    expect(screen.getByRole("option", { name: "0 years old" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "17 years old" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "18 years old" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "17 years old" }));

    fireEvent.click(screen.getByRole("button", { name: "Review stay" }));
    expect(screen.getByText(/Estimated total/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hold selected rooms" }));
    expect(await screen.findByText(/overlaps a Confirmed reservation/)).toBeInTheDocument();
    expect(createHotelReservation).toHaveBeenCalledExactlyOnceWith({
      hotelId, checkIn: stay.checkIn, checkOut: stay.checkOut,
      rooms: [{ roomId: "room-a", adults: 1, children: [17] }, { roomId: "room-b", adults: 1, children: [] }],
    }, expect.any(String));
    expect(replace).not.toHaveBeenCalled();
  });

  it("requires at least one adult across the whole reservation", async () => {
    render(<ReserveHotel hotelId={hotelId} hotelName="Nile View" initialDates={stay} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Room A" }));
    chooseOption("Adults in Room A", "0 adults");
    chooseOption("Children in Room A", "1 child");
    chooseOption("Child 1 age in Room A", "0 years old");

    fireEvent.click(screen.getByRole("button", { name: "Review stay" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Assign at least one adult to this reservation.");
    expect(createHotelReservation).not.toHaveBeenCalled();
  });

  it("returns reservation validation errors to the matching dates and child age controls", async () => {
    vi.mocked(createHotelReservation).mockRejectedValueOnce({
      statusCode: 400,
      message: "Validation failed",
      errors: [
        { field: "checkIn", messages: ["Check-in date is no longer valid."] },
        { field: "rooms.0.children.0", messages: ["Enter a valid age for this child."] },
      ],
    });
    render(<ReserveHotel hotelId={hotelId} hotelName="Nile View" initialDates={stay} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Room A" }));
    chooseOption("Children in Room A", "1 child");
    chooseOption("Child 1 age in Room A", "8 years old");
    fireEvent.click(screen.getByRole("button", { name: "Review stay" }));
    fireEvent.click(screen.getByRole("button", { name: "Hold selected rooms" }));

    expect(await screen.findByText("Check-in date is no longer valid.")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid age for this child.")).toBeInTheDocument();
    expect(screen.getByLabelText("Check-in date")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("combobox", { name: "Child 1 age in Room A" })).toHaveAttribute("aria-invalid", "true");
  });

  it("rejects reversed dates without checking availability", () => {
    render(<ReserveHotel hotelId={hotelId} hotelName="Nile View" initialDates={{ checkIn: stay.checkIn, checkOut: stay.checkIn }} />);
    fireEvent.click(screen.getByRole("button", { name: "Check availability" }));
    expect(screen.getByText("Check-out must be after check-in.")).toBeInTheDocument();
    expect(getAvailableRooms).not.toHaveBeenCalled();
  });

  it("shows server groups and hides unavailable or foreign reservation details", async () => {
    vi.mocked(listHotelReservations).mockResolvedValue({
      upcoming: [record({ rooms: [
        { ...offer, name: "Room A", roomId: "room-a", adults: 2, children: [6] },
        { ...secondOffer, roomId: "room-b", adults: 1, children: [] },
      ] })],
      past: [], cancelled: [],
    });
    vi.mocked(getHotelReservation).mockRejectedValue({ statusCode: 404 });
    const list = render(<MyHotelReservations />);
    expect(await screen.findByRole("link", { name: /Nile View/ })).toHaveAttribute("href", `/hotel-bookings/${id}`);
    expect(screen.getByText("Rooms: Room A, Room B")).toBeInTheDocument();
    expect(screen.getByText("Guests: 3 adults, 1 child")).toBeInTheDocument();
    expect(screen.getByText("Total: EGP 200.00")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Past" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cancelled" })).toBeInTheDocument();
    list.unmount();

    render(<HotelReservationDetails id={id} />);
    expect(await screen.findByText("Reservation not found.")).toBeInTheDocument();
    expect(screen.queryByText("ABCD2345")).not.toBeInTheDocument();
  });

  it("paginates grouped reservations in ten-item pages without losing or duplicating entries", async () => {
    const reservations = Array.from({ length: 25 }, (_, index) => record({
      id: `reservation-${index + 1}`,
      bookingReference: `REF${index + 1}`,
      hotelName: `Hotel ${index + 1}`,
    }));
    vi.mocked(listHotelReservations).mockResolvedValue({
      upcoming: reservations.slice(0, 12),
      past: reservations.slice(12, 20),
      cancelled: reservations.slice(20),
    });

    render(<MyHotelReservations />);

    const pagination = await screen.findByRole("navigation", { name: "Pagination for hotel reservations" });
    expect(pagination).toHaveTextContent("Page 1 of 3");
    expect(pagination).toHaveTextContent("25 hotel reservations");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("link", { name: /^Hotel 1 · REF1$/ })).toBeInTheDocument();
    expect(screen.getAllByRole("link").filter((link) => /Hotel \d+/.test(link.textContent ?? ""))).toHaveLength(10);
    expect(screen.queryByRole("link", { name: /^Hotel 11 · REF11$/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(pagination).toHaveTextContent("Page 2 of 3");
    expect(screen.getAllByRole("link").filter((link) => /Hotel \d+/.test(link.textContent ?? ""))).toHaveLength(10);
    expect(screen.getByRole("link", { name: /^Hotel 11 · REF11$/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Hotel 1 · REF1$/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(pagination).toHaveTextContent("Page 3 of 3");
    expect(screen.getAllByRole("link").filter((link) => /Hotel \d+/.test(link.textContent ?? ""))).toHaveLength(5);
    expect(screen.getByRole("link", { name: /^Hotel 25 · REF25$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("returns an expired reservation to availability with the original hotel and dates", async () => {
    vi.mocked(getHotelReservation).mockResolvedValue(record({ status: "Expired", payment: undefined }));
    render(<HotelReservationDetails id={id} />);
    expect(await screen.findByRole("link", { name: "Check availability for a new hold" })).toHaveAttribute(
      "href", `/hotel-bookings/new?hotelId=${hotelId}&checkIn=2099-12-01&checkOut=2099-12-03`,
    );
    expect(screen.queryByRole("link", { name: "Review policies and pay" })).not.toBeInTheDocument();
  });

  it("requires confirmation after a quote and displays the actual pending refund", async () => {
    vi.mocked(getHotelReservation).mockResolvedValueOnce(record());
    const quote = { refundAmount: { currency: "EGP", value: 10000 }, refundPercentage: 50 };
    const refund = { id: "refund-a", amount: quote.refundAmount, status: "Pending" as const };
    vi.mocked(quoteHotelCancellation).mockResolvedValue(quote);
    vi.mocked(cancelHotelReservation).mockResolvedValue({ ...quote, status: "Cancelled", refund });
    vi.mocked(getHotelReservation).mockResolvedValue(record({ status: "Cancelled", refund }));
    render(<HotelReservationDetails id={id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Check cancellation refund" }));
    expect(await screen.findByText(/Estimated refund.*50%/)).toBeInTheDocument();
    expect(cancelHotelReservation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel entire reservation" }));
    expect(await screen.findByText(/Your refund of .* is being processed/)).toBeInTheDocument();
    expect(screen.getByText("Paid")).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
  });

  it("offers a review only when the reservation API marks it eligible", async () => {
    vi.mocked(getHotelReservation).mockResolvedValueOnce(record({ status: "Completed" }))
      .mockResolvedValueOnce(record({ status: "Completed", reviewStatus: "eligible" }));
    vi.mocked(submitHotelReview).mockResolvedValue({ id: "review-a", rating: 5, text: "", createdAt: "" });
    render(<HotelReservationDetails id={id} />);
    const refresh = await screen.findByRole("button", { name: "Refresh status" });
    expect(screen.queryByRole("button", { name: "Submit review" })).not.toBeInTheDocument();
    fireEvent.click(refresh);
    fireEvent.focus(await screen.findByRole("combobox", { name: "Rating" }));
    fireEvent.click(screen.getByRole("option", { name: "5 out of 5" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));
    expect(await screen.findByText("Your review has been submitted.")).toBeInTheDocument();
    expect(submitHotelReview).toHaveBeenCalledWith(id, { rating: 5 });
  });

  it("maps backend review validation errors to rating and review fields", async () => {
    vi.mocked(getHotelReservation).mockResolvedValueOnce(record({ status: "Completed" }))
      .mockResolvedValueOnce(record({ status: "Completed", reviewStatus: "eligible" }));
    vi.mocked(submitHotelReview).mockRejectedValueOnce({
      statusCode: 400,
      message: "Validation failed",
      errors: [
        { field: "rating", messages: ["Choose a rating."] },
        { field: "text", messages: ["Review text is too long."] },
      ],
    });
    render(<HotelReservationDetails id={id} />);
    fireEvent.click(await screen.findByRole("button", { name: "Refresh status" }));
    const rating = await screen.findByRole("combobox", { name: "Rating" });
    fireEvent.focus(rating);
    fireEvent.click(screen.getByRole("option", { name: "5 out of 5" }));
    fireEvent.change(screen.getByLabelText("Review (optional)"), { target: { value: "A good stay." } });
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));

    expect(await screen.findByText("Choose a rating.")).toBeInTheDocument();
    expect(screen.getByText("Review text is too long.")).toBeInTheDocument();
    expect(rating).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Review (optional)")).toHaveAttribute("aria-invalid", "true");
  });

  it("lets the traveler edit their submitted rating and review", async () => {
    const review = { id: "review-a", reservationId: id, hotelId, rating: 4, text: "Quiet stay", createdAt: "2026-11-20T12:00:00.000Z", updatedAt: "2026-11-20T12:00:00.000Z" };
    vi.mocked(getHotelReservation).mockResolvedValue(record({ status: "Completed", reviewStatus: "submitted", review }));
    vi.mocked(updateHotelReview).mockResolvedValue({ ...review, rating: 5, text: "Wonderful stay" });
    render(<HotelReservationDetails id={id} />);

    fireEvent.click(await screen.findByRole("button", { name: "Edit review" }));
    fireEvent.focus(screen.getByRole("combobox", { name: "Rating" }));
    fireEvent.click(screen.getByRole("option", { name: "5 out of 5" }));
    fireEvent.change(screen.getByLabelText("Review (optional)"), { target: { value: "Wonderful stay" } });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));

    expect(await screen.findByText("Your review has been updated.")).toBeInTheDocument();
    expect(screen.getByText("Wonderful stay")).toBeInTheDocument();
    expect(updateHotelReview).toHaveBeenCalledWith("review-a", { rating: 5, text: "Wonderful stay" });
  });

  it("asks for confirmation before deleting a review and then allows a replacement", async () => {
    const review = { id: "review-a", reservationId: id, hotelId, rating: 4, text: "Quiet stay", createdAt: "2026-11-20T12:00:00.000Z", updatedAt: "2026-11-20T12:00:00.000Z" };
    vi.mocked(getHotelReservation).mockResolvedValue(record({ status: "Completed", reviewStatus: "submitted", review }));
    vi.mocked(deleteHotelReview).mockResolvedValue({ deleted: true });
    render(<HotelReservationDetails id={id} />);

    fireEvent.click(await screen.findByRole("button", { name: "Delete review" }));
    expect(screen.getByText(/Delete your rating and review/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));

    expect(await screen.findByText("Your review has been deleted.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit review" })).toBeInTheDocument();
    expect(deleteHotelReview).toHaveBeenCalledWith("review-a");
  });
});
