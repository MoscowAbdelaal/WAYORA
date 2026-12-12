import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PassengerDetails } from "./passenger-details";
import { saveFlightBookingDraft } from "../../lib/booking-draft";
import { getFlightBookingSummary } from "../../lib/api/bookings";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("../../lib/booking-draft", () => ({ saveFlightBookingDraft: vi.fn() }));
vi.mock("../../lib/api/bookings", () => ({ getFlightBookingSummary: vi.fn() }));

describe("PassengerDetails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getFlightBookingSummary).mockResolvedValue({} as never);
  });
  it("requires valid passenger data before saving and continues with a round-trip draft", async () => {
    render(<PassengerDetails selection={{ tripType: "round-trip", flightId: "f1", cabinId: "c1", returnFlightId: "f2", returnCabinId: "c2", passengers: 1 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Review booking summary" }));
    expect(screen.getByText("Enter a first name.")).toBeInTheDocument();
    expect(screen.getByLabelText("First name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("Check passenger details")).not.toBeInTheDocument();
    expect(saveFlightBookingDraft).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Sara" } });
    fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Ali" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "sara@example.com" } });
    fireEvent.change(screen.getByLabelText("Date of birth"), { target: { value: "1990-04-10" } });
    fireEvent.change(screen.getByLabelText("Passport or ID number"), { target: { value: "A12345678" } });
    fireEvent.change(screen.getByLabelText("Extra bags"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Extra bag 1 weight (kg)"), { target: { value: "12.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Review booking summary" }));
    await waitFor(() => expect(saveFlightBookingDraft).toHaveBeenCalledWith(expect.objectContaining({ tripType: "round-trip", flightId: "f1", returnFlightId: "f2", passengers: [{ firstName: "Sara", lastName: "Ali", email: "sara@example.com", dateOfBirth: "1990-04-10", passportOrIdNumber: "A12345678", extraBags: 1, extraBagWeightsKg: [12.5] }] })));
    expect(getFlightBookingSummary).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/flight-bookings/summary");
  });

  it("shows a server baggage-limit error under the matching field and stays on passenger details", async () => {
    vi.mocked(getFlightBookingSummary).mockRejectedValue({
      statusCode: 400,
      message: "Must be between 0 and 2",
      field: "passengers.0.extraBags",
    });
    render(<PassengerDetails selection={{ tripType: "one-way", flightId: "f1", cabinId: "c1", passengers: 1 }} />);
    const passenger = screen.getByRole("group", { name: "Passenger 1" });
    fireEvent.change(within(passenger).getByLabelText("First name"), { target: { value: "Sara" } });
    fireEvent.change(within(passenger).getByLabelText("Last name"), { target: { value: "Ali" } });
    fireEvent.change(within(passenger).getByLabelText("Email"), { target: { value: "sara@example.com" } });
    fireEvent.change(within(passenger).getByLabelText("Date of birth"), { target: { value: "1990-04-10" } });
    fireEvent.change(within(passenger).getByLabelText("Passport or ID number"), { target: { value: "A12345678" } });
    fireEvent.change(within(passenger).getByRole("spinbutton"), { target: { value: "3" } });
    fireEvent.change(within(passenger).getByLabelText("Extra bag 1 weight (kg)"), { target: { value: "10" } });
    fireEvent.change(within(passenger).getByLabelText("Extra bag 2 weight (kg)"), { target: { value: "10" } });
    fireEvent.change(within(passenger).getByLabelText("Extra bag 3 weight (kg)"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Review booking summary" }));

    expect(await within(passenger).findByText("Must be between 0 and 2")).toBeInTheDocument();
    expect(within(passenger).getByLabelText("Extra bags")).toHaveAttribute("aria-invalid", "true");
    expect(push).not.toHaveBeenCalled();
    expect(saveFlightBookingDraft).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Passenger details" })).toBeInTheDocument();
  });

  it("maps multiple structured server validation errors to their passenger fields", async () => {
    vi.mocked(getFlightBookingSummary).mockRejectedValue({
      statusCode: 400,
      message: "Validation failed",
      errors: [
        { field: "passengers.0.firstName", messages: ["Enter a valid first name."] },
        { field: "passengers.0.email", messages: ["Use a valid email address."] },
      ],
    });
    render(<PassengerDetails selection={{ tripType: "one-way", flightId: "f1", cabinId: "c1", passengers: 1 }} />);
    const passenger = screen.getByRole("group", { name: "Passenger 1" });
    fireEvent.change(within(passenger).getByLabelText("First name"), { target: { value: "Sara" } });
    fireEvent.change(within(passenger).getByLabelText("Last name"), { target: { value: "Ali" } });
    fireEvent.change(within(passenger).getByLabelText("Email"), { target: { value: "sara@example.com" } });
    fireEvent.change(within(passenger).getByLabelText("Date of birth"), { target: { value: "1990-04-10" } });
    fireEvent.change(within(passenger).getByLabelText("Passport or ID number"), { target: { value: "A12345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Review booking summary" }));

    expect(await within(passenger).findByText("Enter a valid first name.")).toBeInTheDocument();
    expect(within(passenger).getByText("Use a valid email address.")).toBeInTheDocument();
    expect(within(passenger).getByLabelText("First name")).toHaveAttribute("aria-invalid", "true");
    expect(within(passenger).getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("alert", { name: "Validation failed" })).not.toBeInTheDocument();
  });

  it("shows and clears the extra-bags error under its control", () => {
    render(<PassengerDetails selection={{ tripType: "one-way", flightId: "f1", cabinId: "c1", passengers: 1 }} />);
    const passenger = screen.getByRole("group", { name: "Passenger 1" });
    fireEvent.change(within(passenger).getByLabelText("First name"), { target: { value: "Sara" } });
    fireEvent.change(within(passenger).getByLabelText("Last name"), { target: { value: "Ali" } });
    fireEvent.change(within(passenger).getByLabelText("Email"), { target: { value: "sara@example.com" } });
    fireEvent.change(within(passenger).getByLabelText("Date of birth"), { target: { value: "1990-04-10" } });
    fireEvent.change(within(passenger).getByLabelText("Passport or ID number"), { target: { value: "A12345678" } });
    const bags = within(passenger).getByRole("spinbutton");
    fireEvent.change(bags, { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Review booking summary" }));

    expect(within(passenger).getByText("Enter a whole number of bags (0 or more).")).toBeInTheDocument();
    expect(bags).toHaveAttribute("aria-invalid", "true");
    expect(saveFlightBookingDraft).not.toHaveBeenCalled();

    fireEvent.change(bags, { target: { value: "1" } });
    expect(within(passenger).queryByText("Enter a whole number of bags (0 or more).")).not.toBeInTheDocument();
  });

  it("groups each traveler and exposes consistent name, email, and baggage controls", () => {
    render(<PassengerDetails selection={{ tripType: "one-way", flightId: "f1", cabinId: "c1", passengers: 2 }} />);

    const firstPassenger = screen.getByRole("group", { name: "Passenger 1" });
    const secondPassenger = screen.getByRole("group", { name: "Passenger 2" });
    expect(within(firstPassenger).getByLabelText("First name")).toBeInTheDocument();
    expect(within(firstPassenger).getByLabelText("Last name")).toBeInTheDocument();
    expect(within(firstPassenger).getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(within(firstPassenger).getByLabelText("Date of birth")).toHaveAttribute("type", "date");
    expect(within(firstPassenger).getByLabelText("Passport or ID number")).toBeInTheDocument();
    expect(within(secondPassenger).getByLabelText("First name")).toBeInTheDocument();
    expect(screen.getAllByRole("spinbutton")).toHaveLength(2);

    fireEvent.click(within(firstPassenger).getByRole("button", { name: "Increase extra bags" }));
    expect(within(firstPassenger).getByLabelText("Extra bags")).toHaveValue(1);
    expect(within(secondPassenger).getByLabelText("Extra bags")).toHaveValue(0);
  });
});
