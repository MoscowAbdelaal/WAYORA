import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPayment, retryPayment, startPayment } from "../../lib/api/payments";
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
    clientSecret: "pi_test_secret_fixture",
  });

  beforeEach(() => {
    vi.resetAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("waits for the backend before showing confirmation after Elements returns", async () => {
    const checkout = payment();
    vi.mocked(startPayment).mockResolvedValue(checkout);
    const verified = Promise.withResolvers<PaymentView>();
    vi.mocked(getPayment).mockReturnValue(verified.promise);
    confirmPayment.mockResolvedValue({
      paymentIntent: { status: "succeeded" },
    });

    render(<PaymentCheckout bookingType="hotel" bookingId={bookingId} />);
    expect(await screen.findByText("Stripe card fields")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pay with test card" }));
    expect(
      await screen.findByText("Waiting for payment verification…"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Payment verified. Your booking is confirmed."),
    ).not.toBeInTheDocument();
    expect(getPayment).toHaveBeenCalledWith(paymentId, expect.any(AbortSignal));

    await act(async () =>
      verified.resolve({ ...checkout, status: "Succeeded" }),
    );
    expect(
      await screen.findByText("Payment verified. Your booking is confirmed."),
    ).toBeInTheDocument();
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
    expect(await screen.findByText("Payment verified. Refund status Pending.")).toBeInTheDocument();
    expect(screen.queryByText("Payment verified. Your booking is confirmed.")).not.toBeInTheDocument();
  });
});
