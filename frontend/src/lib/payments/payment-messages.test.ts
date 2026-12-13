import { describe, expect, it } from "vitest";
import {
  cardPaymentMessage,
  paymentActionMessage,
  paymentStatusLabel,
  refundStatusLabel,
  refundStatusMessage,
} from "./payment-messages";

describe("payment user messages", () => {
  it("turns provider checkout outages into actionable, provider-neutral guidance", () => {
    expect(
      paymentActionMessage(
        { statusCode: 503, message: "Stripe checkout is temporarily unavailable" },
        "start",
      ),
    ).toBe(
      "We couldn't prepare secure payment just now. Your booking is not confirmed. Try again while the booking hold is active.",
    );
  });

  it("warns against another payment while a result is uncertain", () => {
    expect(
      paymentActionMessage(
        { statusCode: 0, message: "socket hang up" },
        "status",
      ),
    ).toContain("before trying to pay");
  });

  it("explains expired holds in booking language", () => {
    expect(
      paymentActionMessage(
        { statusCode: 409, message: "The booking hold has expired" },
        "retry",
      ),
    ).toContain("seats or room are no longer reserved");
  });

  it("maps bank declines without showing provider error text", () => {
    expect(
      cardPaymentMessage({
        type: "card_error",
        code: "card_declined",
        message: "raw gateway detail",
      }),
    ).toBe("Your bank declined this card. Try another card or contact your bank.");
  });

  it("explains refund processing and delivery", () => {
    expect(refundStatusMessage("Pending", "EGP 100.00")).toContain(
      "Your refund of EGP 100.00 is being processed",
    );
    expect(refundStatusMessage("Refunded")).toContain(
      "sent to your original payment method",
    );
    expect(refundStatusMessage("Failed")).toContain("contact support");
  });

  it("uses traveler-friendly payment and refund status labels", () => {
    expect(paymentStatusLabel("Succeeded")).toBe("Paid");
    expect(paymentStatusLabel("Pending")).toBe("Awaiting payment");
    expect(refundStatusLabel("Pending")).toBe("Processing");
    expect(refundStatusLabel("Failed")).toBe("Needs attention");
  });

  it("explains uncertain cancellations without exposing backend details", () => {
    expect(
      paymentActionMessage(
        { statusCode: 503, message: "internal provider exception" },
        "cancel",
      ),
    ).toContain("Refresh the booking before trying again");
  });
});
