import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPayment, retryPayment, startPayment, verifyCheckout } from "../../lib/api/payments";
import type {
  PaymentCheckout as CheckoutResponse,
  PaymentView,
} from "../../lib/api/payments";
import { PaymentCheckout } from "./payment-checkout";

const { confirmPayment } = vi.hoisted(() => ({ confirmPayment: vi.fn() }));
vi.mock("@stripe/stripe-js", () => ({
  loadStripe: vi.fn(() => Promise.resolve({})),
}));
vi.mock("@stripe/react-stripe-js", () => ({
  Elements: ({ children }: { children: React.ReactNode }) => children,
  PaymentElement: () => <div>Stripe card fields</div>,
  useStripe: () => ({ confirmPayment }),
  useElements: () => ({}),
}));
vi.mock("../../lib/config/env", () => ({
  env: { stripePublishableKey: "pk_test_Fixture" },
}));
vi.mock("../../lib/api/payments", () => ({
  getPayment: vi.fn(),
  retryPayment: vi.fn(),
  startPayment: vi.fn(),
  verifyCheckout: vi.fn(),
}));

describe("Stripe payment checkout", () => {
  const bookingId = "65b01d0a7e1a1f3059c809aa";
  const paymentId = "65b01d0a7e1a1f3059c809ab";
  const payment = (): CheckoutResponse => ({
    id: paymentId,
    bookingId,
    bookingType: "hotel",
    currency: "EGP",
    amount: 10000,
    status: "Pending",
    refundStatus: null,
    holdExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    checkoutUrl: null,
    clientSecret: "pi_test_secret_fixture",
  });

  beforeEach(() => {
    vi.resetAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("waits for the backend before showing confirmation after Elements returns", async () => {
    const checkout = payment();
    vi.mocked(startPayment).mockResolvedValue(checkout);
    vi.mocked(verifyCheckout).mockResolvedValue({ ...checkout, status: "Pending" });
    const verified = Promise.withResolvers<PaymentView>();
    vi.mocked(getPayment).mockReturnValue(verified.promise);
    confirmPayment.mockResolvedValue({
      paymentIntent: { status: "succeeded" },
    });

    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    expect(await screen.findByText("Stripe card fields")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pay securely" }));
    expect(
      await screen.findByText("Waiting for payment verification…"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Payment verified."),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(getPayment).toHaveBeenCalledWith(paymentId, expect.any(AbortSignal)));

    await act(async () =>
      verified.resolve({ ...checkout, status: "Succeeded" }),
    );
    expect(
      await screen.findByText("Your hotel reservation is confirmed."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View your reservation" })).toHaveAttribute("href", `/hotel-bookings/${bookingId}`);
  });

  it("shows verified flight confirmation and a booking-details link", async () => {
    const checkout = { ...payment(), bookingType: "flight" as const };
    vi.mocked(startPayment).mockResolvedValue(checkout);
    confirmPayment.mockResolvedValue({ paymentIntent: { status: "succeeded" } });
    vi.mocked(verifyCheckout).mockResolvedValue({ ...checkout, status: "Succeeded" });

    render(<PaymentCheckout bookingType="flight" bookingId={bookingId} />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay securely" }));

    expect(await screen.findByText("Your flight booking is confirmed.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View your flight booking" })).toHaveAttribute("href", `/flight-bookings/${bookingId}`);
  });

  it("keeps new payment entry on the branded Wayora page with embedded card fields", async () => {
    vi.mocked(startPayment).mockResolvedValue({
      ...payment(),
      checkoutUrl: null,
    });
    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    expect(await screen.findByText("WAYORA checkout")).toBeInTheDocument();
    expect(await screen.findByText("Stripe card fields")).toBeInTheDocument();
  });

  it("keeps card entry available after a confirmed card decline", async () => {
    vi.mocked(startPayment).mockResolvedValue(payment());
    confirmPayment.mockResolvedValue({
      error: { type: "card_error", code: "card_declined", message: "The card was declined." },
    });

    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay securely" }));

    expect(await screen.findByText("Your bank declined this card. Try another card or contact your bank.")).toBeInTheDocument();
    expect(screen.getByText("Stripe card fields")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pay securely" })).toBeEnabled();
    expect(screen.queryByText("Waiting for payment verification…")).not.toBeInTheDocument();
    expect(verifyCheckout).not.toHaveBeenCalled();
  });

  it("keeps card entry available when Stripe returns requires_payment_method without an error object", async () => {
    vi.mocked(startPayment).mockResolvedValue(payment());
    confirmPayment.mockResolvedValue({ paymentIntent: { status: "requires_payment_method" } });

    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    fireEvent.click(await screen.findByRole("button", { name: "Pay securely" }));

    expect(await screen.findByText("Your payment wasn't approved. Try another card while your booking hold is active.")).toBeInTheDocument();
    expect(screen.getByText("Stripe card fields")).toBeInTheDocument();
    expect(screen.queryByText("Waiting for payment verification…")).not.toBeInTheDocument();
    expect(verifyCheckout).not.toHaveBeenCalled();
  });

  it("checks the verified payment after returning from hosted Checkout", async () => {
    window.history.replaceState(null, "", `/?payment=${paymentId}&session_id=cs_test_fixture`);
    const pending = { ...payment(), checkoutUrl: null, clientSecret: null };
    vi.mocked(getPayment).mockResolvedValue(pending);
    vi.mocked(verifyCheckout).mockResolvedValue({ ...pending, status: "Succeeded" });
    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    expect(await screen.findByText("Your hotel reservation is confirmed.")).toBeInTheDocument();
    expect(getPayment).toHaveBeenCalledWith(paymentId, expect.any(AbortSignal));
    expect(verifyCheckout).toHaveBeenCalledWith(paymentId, expect.any(AbortSignal));
  });

  it("returns a traveler from an old hosted Checkout attempt to embedded payment", async () => {
    window.history.replaceState(null, "", `/?payment=${paymentId}&cancelled=1`);
    const pending = { ...payment(), checkoutUrl: null, clientSecret: null };
    vi.mocked(getPayment).mockResolvedValue(pending);
    vi.mocked(retryPayment).mockResolvedValue(payment());
    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    expect(await screen.findByText("Stripe card fields")).toBeInTheDocument();
    expect(screen.getByText("Your booking is still held while the countdown is active. You can retry the payment here.")).toBeInTheDocument();
    expect(retryPayment).toHaveBeenCalledWith(paymentId);
  });

  it("checks the backend on a Stripe return and retries the same payment after failure", async () => {
    const checkout = payment();
    window.history.replaceState(
      null,
      "",
      `/?payment=${paymentId}&payment_intent=pi_test&payment_intent_client_secret=temporary&redirect_status=succeeded`,
    );
    vi.mocked(getPayment).mockResolvedValue({ ...checkout, status: "Failed" });
    vi.mocked(retryPayment).mockResolvedValue(checkout);
    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Retry payment" }),
    );
    expect(await screen.findByText("Stripe card fields")).toBeInTheDocument();
    expect(retryPayment).toHaveBeenCalledWith(paymentId);
    expect(window.location.search).toBe(`?payment=${paymentId}`);
    expect(startPayment).not.toHaveBeenCalled();
  });

  it("shows the refund status when revisiting checkout after a paid booking was cancelled", async () => {
    window.history.replaceState(null, "", `/?payment=${paymentId}`);
    vi.mocked(getPayment).mockResolvedValue({
      ...payment(),
      status: "Succeeded",
      refundStatus: "Pending",
    });
    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    expect(await screen.findByText("Payment received. Your refund is being processed. We'll update this booking when it has been sent.")).toBeInTheDocument();
    expect(screen.queryByText("Your hotel reservation is confirmed.")).not.toBeInTheDocument();
  });

  it("closes payment at expiration and lets the traveler recheck a late webhook", async () => {
    vi.useFakeTimers();
    try {
      const checkout = { ...payment(), holdExpiresAt: new Date(Date.now() + 1000).toISOString() };
      vi.mocked(startPayment).mockResolvedValue(checkout);
      vi.mocked(getPayment).mockResolvedValue(checkout);
      confirmPayment.mockResolvedValue({ paymentIntent: { status: "succeeded" } });
      render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
      await act(async () => { await Promise.resolve(); });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Pay securely" })); });
      await act(async () => { await vi.advanceTimersByTimeAsync(30_001); });

      expect(screen.getByText("Your booking hold has expired")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Resume checkout" })).not.toBeInTheDocument();
      expect(screen.queryByText("Your hotel reservation is confirmed.")).not.toBeInTheDocument();
      vi.mocked(verifyCheckout).mockResolvedValue({ ...checkout, status: "Refund Required", refundStatus: "Pending" });
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check payment status" })); });
      expect(screen.getByText("Your refund is being processed. We'll update this booking when it has been sent.")).toBeInTheDocument();
      expect(screen.queryByText("Your hotel reservation is confirmed.")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not suggest another card after a failed payment hold has expired", async () => {
    window.history.replaceState(null, "", `/?payment=${paymentId}`);
    vi.mocked(getPayment).mockResolvedValue({
      ...payment(),
      status: "Failed",
      holdExpiresAt: new Date(Date.now() - 1000).toISOString(),
    });

    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);

    expect(await screen.findByText("Your booking hold has expired")).toBeInTheDocument();
    expect(screen.queryByText("Payment wasn’t completed")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry payment" })).not.toBeInTheDocument();
  });
});
