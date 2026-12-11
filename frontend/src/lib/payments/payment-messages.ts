import type { ApiError } from "../../types/api";

export type PaymentAction = "start" | "retry" | "status" | "quote" | "cancel";
export type RefundState = "Pending" | "Refunded" | "Failed";
export type PaymentState = "Pending" | "Failed" | "Succeeded" | "Cancelled" | "Refund Required";

export function paymentStatusLabel(status: PaymentState): string {
  switch (status) {
    case "Pending":
      return "Awaiting payment";
    case "Failed":
      return "Not completed";
    case "Succeeded":
      return "Paid";
    case "Cancelled":
      return "Cancelled";
    case "Refund Required":
      return "Refund in progress";
  }
}

export function refundStatusLabel(status: RefundState): string {
  switch (status) {
    case "Pending":
      return "Processing";
    case "Refunded":
      return "Sent";
    case "Failed":
      return "Needs attention";
  }
}

export function paymentActionMessage(
  error: unknown,
  action: PaymentAction,
): string {
  const value = error as Partial<ApiError> | null;
  const status = value?.statusCode;
  const rawMessage = Array.isArray(value?.message)
    ? value.message.join(" ")
    : value?.message ?? "";
  const message = rawMessage.toLowerCase();

  if (action === "cancel") {
    if (status === 409)
      return "This booking has changed and can no longer be cancelled from this page. Refresh the booking to see its current status.";
    if (!status || status === 0 || status >= 500)
      return "We couldn't confirm whether the cancellation went through. Refresh the booking before trying again.";
    return "We couldn't cancel this booking. Refresh its details and try again if it is still eligible.";
  }

  if (action === "quote") {
    if (status === 409)
      return "This booking is no longer eligible for a cancellation refund estimate. Refresh the booking to see its current status.";
    if (!status || status === 0 || status >= 500)
      return "We couldn't calculate the refund estimate just now. Your booking has not been cancelled. Try again shortly.";
    return "We couldn't calculate the refund estimate. Check the booking details and try again.";
  }

  if (action === "status") {
    if (status === 404)
      return "We couldn't find this payment. Return to your booking details and refresh its status.";
    if (status === 401 || status === 403)
      return "Your session may have expired. Sign in again, then reopen your booking to check payment status.";
    if (!status || status === 0 || status >= 500)
      return "We couldn't check whether your payment completed. Check the status again before trying to pay.";
    return "We couldn't load this payment's status. Return to your booking details and try again.";
  }

  if (status === 409) {
    if (message.includes("hold"))
      return "Your booking hold has expired. The seats or room are no longer reserved. Return to search to make a new booking.";
    if (message.includes("cancel"))
      return "This payment attempt was cancelled. Return to your booking details to check whether the hold is still active.";
    return "The booking details have changed, so this payment can't continue. Return to the booking and review its current status and total.";
  }
  if (status === 401 || status === 403)
    return "Your session may have expired. Sign in again, then reopen your booking to continue.";
  if (status === 404)
    return "We couldn't find this booking. Return to your bookings and open it again.";
  if (status === 429)
    return "There have been several payment attempts. Wait a moment, then try again.";
  if (status === 400)
    return "Review and accept the provider's policies before continuing to payment.";
  if (!status || status === 0 || status >= 500) {
    return action === "retry"
      ? "We couldn't reopen the payment. Your booking is not confirmed. Try again while the booking hold is active."
      : "We couldn't prepare secure payment just now. Your booking is not confirmed. Try again while the booking hold is active.";
  }
  return "We couldn't prepare payment for this booking. Refresh the booking details and try again if the hold is still active.";
}

export function cardPaymentMessage(error: {
  type?: string;
  code?: string;
  message?: string;
}): string {
  if (error.type === "validation_error")
    return "Check the card fields and correct any highlighted details.";

  switch (error.code) {
    case "card_declined":
      return "Your bank declined this card. Try another card or contact your bank.";
    case "insufficient_funds":
      return "This card doesn't have enough available funds. Try another card.";
    case "expired_card":
      return "This card has expired. Use a different card.";
    case "incorrect_cvc":
      return "The security code doesn't match. Check it and try again.";
    case "incorrect_number":
      return "The card number doesn't look right. Check it and try again.";
    case "authentication_required":
      return "Your bank requires an extra verification step. Complete the prompt or try another card.";
    case "processing_error":
      return "Your bank couldn't process this payment. Wait a moment or try another card.";
  }

  if (error.type === "api_connection_error" || error.type === "api_error")
    return "We couldn't confirm the payment response. Checking your booking status now; don't submit another payment while we check.";
  return "Your payment wasn't completed. Try another card while your booking hold is active.";
}

export function refundStatusMessage(
  status: RefundState,
  formattedAmount?: string,
): string {
  const amount = formattedAmount ? " of " + formattedAmount : "";
  switch (status) {
    case "Pending":
      return "Your refund" + amount + " is being processed. We'll update this booking when it has been sent.";
    case "Refunded":
      return "Your refund" + amount + " was sent to your original payment method. Your bank may take additional time to post it.";
    case "Failed":
      return "We couldn't complete your refund" + amount + ". Please contact support and include your booking reference.";
  }
}
