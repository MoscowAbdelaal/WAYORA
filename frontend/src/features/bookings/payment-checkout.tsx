"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Spinner } from "../../components/ui/spinner";
import { getPayment, retryPayment, startPayment, verifyCheckout } from "../../lib/api/payments";
import type {
  PaymentView,
  PaymentCheckout as CheckoutResponse,
} from "../../lib/api/payments";
import { env } from "../../lib/config/env";
import { cardPaymentMessage, paymentActionMessage, refundStatusMessage } from "../../lib/payments/payment-messages";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import { reservationPath } from "../../lib/utils/hotel-reservation";
import type { PolicyBookingType } from "../../types/booking-policies";
import { HoldCountdown, useHoldSeconds } from "../hotels/reservation-ui";

let stripeClientPromise: ReturnType<typeof loadStripe> | null = null;
function getStripeClient() {
  if (!/^pk_test_[a-zA-Z0-9]+$/.test(env.stripePublishableKey)) return null;
  stripeClientPromise ??= loadStripe(env.stripePublishableKey);
  return stripeClientPromise;
}

type Checkout = { payment: PaymentView; secret?: string; verifying?: boolean; timedOut?: boolean; cancelled?: boolean };
const VERIFICATION_TIMEOUT = 30_000;

export function PaymentCheckout({
  bookingType,
  bookingId,
}: {
  bookingType: PolicyBookingType;
  bookingId: string;
}) {
  const [checkout, setCheckout] = useState<Checkout>();
  const [failure, setFailure] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retryLock = useRef(false);
  const initialReconcile = useRef(false);
  const policyPath = `/bookings/${bookingType}/${bookingId}/policies`;
  const isHotel = bookingType === "hotel";

  useEffect(() => {
    const controller = new AbortController();
    async function open() {
      const url = new URL(window.location.href);
      const candidateId = url.searchParams.get("payment");
      const paymentId = candidateId && /^[a-f0-9]{24}$/i.test(candidateId) ? candidateId : null;
      const returnedFromStripe = url.searchParams.has("payment_intent") ||
        url.searchParams.has("payment_intent_client_secret") || url.searchParams.has("session_id") || url.searchParams.get("verify") === "1";
      const returnedFromCheckout = url.searchParams.has("session_id");
      const returnedCancelled = url.searchParams.get("cancelled") === "1";
      if (returnedFromStripe) rememberPayment(paymentId, true);
      try {
        if (paymentId) {
          let payment = await getPayment(paymentId, controller.signal);
          if (
            payment.bookingId !== bookingId ||
            payment.bookingType !== bookingType
          )
            throw new Error("Payment does not belong to this booking.");
          if (controller.signal.aborted) return;
          if (returnedFromCheckout && payment.status === "Pending") {
            payment = await verifyCheckout(paymentId, controller.signal);
          }
          if (returnedCancelled && payment.status === "Pending") {
            const resumed = await retryPayment(paymentId);
            if (!controller.signal.aborted) setCheckout({ ...openCheckout(resumed), cancelled: true });
            return;
          }
          if (
            payment.status !== "Pending" ||
            returnedFromStripe ||
            Date.parse(payment.holdExpiresAt) <= Date.now()
          ) {
            if (payment.status !== "Pending") rememberPayment(paymentId);
            setCheckout({ payment, verifying: payment.status === "Pending" });
            return;
          }
        }
        const payment = await startPayment(
          bookingType,
          bookingId,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          const next = openCheckout(payment);
          setCheckout(next);
        }
      } catch (error) {
        if (!controller.signal.aborted) setFailure(paymentActionMessage(error, paymentId ? "status" : "start"));
      }
    }
    void open();
    return () => controller.abort();
  }, [attempt, bookingId, bookingType]);

  const payment = checkout?.payment;
  const deadline = payment?.holdExpiresAt;
  const paymentId = payment?.id;
  const verifying = checkout?.verifying;
  const stripeClient = checkout?.secret ? getStripeClient() : null;
  const hold = useHoldSeconds(deadline);
  const expired = hold === 0;

  useEffect(() => {
    if (!paymentId || !verifying) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const timeout = window.setTimeout(() => {
      controller.abort();
      window.clearTimeout(timer);
      setCheckout((current) => current && { payment: current.payment, timedOut: true });
    }, VERIFICATION_TIMEOUT);
    async function poll() {
      if (initialReconcile.current) {
        timer = window.setTimeout(poll, 250);
        return;
      }
      try {
        const current = await getPayment(paymentId!, controller.signal);
        if (controller.signal.aborted) return;
        const pending = current.status === "Pending";
        if (current.status === "Succeeded" || current.status === "Refund Required") setFailure("");
        if (!pending) rememberPayment(current.id);
        setCheckout({ payment: current, verifying: pending });
        if (!pending) return;
      } catch {
        if (controller.signal.aborted) return;
      }
      timer = window.setTimeout(poll, 2000);
    }
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
    };
  }, [paymentId, verifying]);

  async function retry() {
    if (!paymentId || retryLock.current || !deadline || Date.parse(deadline) <= Date.now()) return;
    retryLock.current = true;
    setFailure("");
    setRetrying(true);
    try {
      setCheckout(openCheckout(await retryPayment(paymentId)));
    } catch (error) {
      setFailure(paymentActionMessage(error, "retry"));
    } finally {
      retryLock.current = false;
      setRetrying(false);
    }
  }

  async function checkPaymentStatus() {
    if (!payment || checkingStatus) return;
    setCheckingStatus(true);
    setFailure("");
    try {
      const current = await verifyCheckout(payment.id);
      setCheckout({ payment: current, verifying: current.status === "Pending" });
    } catch (error) {
      setFailure(paymentActionMessage(error, "status"));
    } finally {
      setCheckingStatus(false);
    }
  }

  async function submitResult(error?: string, definitiveDecline = false) {
    if (!payment) return;
    rememberPayment(payment.id, !definitiveDecline);
    setFailure(error ?? "");
    if (definitiveDecline) {
      // The attempt is known to be declined. Keep the same PaymentIntent available
      // so the traveler can correct or replace the card without losing the form.
      setCheckout((current) => current && { ...current, verifying: false, timedOut: false });
      return;
    }
    setCheckout({ payment, verifying: true });
    initialReconcile.current = true;
    try {
      const current = await verifyCheckout(payment.id);
      setCheckout({ payment: current, verifying: current.status === "Pending" });
      if (current.status !== "Pending") rememberPayment(current.id);
    } catch (cause) {
      setFailure(paymentActionMessage(cause, "status"));
    } finally {
      initialReconcile.current = false;
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 px-4 py-10">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand">WAYORA checkout</p>
        <h1 className="mt-2 text-3xl font-bold">Pay for your {bookingType === "flight" ? "flight" : "hotel stay"}</h1>
        <p className="mt-2 text-sm text-muted">Your booking is confirmed after WAYORA verifies the payment.</p>
      </div>
      {payment && <Card title="Booking total" className="py-4">
        <p className="text-2xl font-semibold">{formatMinorUnits(payment.amount, payment.currency)}</p>
        <p className="mt-1 text-sm text-muted">Final amount for this {bookingType === "flight" ? "flight booking" : "hotel reservation"}</p>
      </Card>}
      {isHotel && (payment?.status === "Pending" || payment?.status === "Failed") && <HoldCountdown seconds={hold} />}
      {!payment && !failure && (
        <Spinner label="Preparing secure payment…" />
      )}
      {failure && (
        <FeedbackMessage tone="error" title="Payment needs attention">
          {failure}
        </FeedbackMessage>
      )}
      {checkout?.secret && stripeClient && deadline && !expired && (
        <Elements
          key={checkout.secret}
          stripe={stripeClient}
          options={{ clientSecret: checkout.secret, appearance: { theme: "stripe" } }}
        >
          <Card title="Secure card payment" subtitle="Card details are encrypted and processed by Stripe. WAYORA does not store your card number.">
            <CardForm onResult={submitResult} deadline={deadline} />
          </Card>
        </Elements>
      )}
      {checkout?.secret && !stripeClient && <FeedbackMessage tone="error" title="Secure card entry is unavailable">
        We couldn&apos;t load the secure payment fields. Refresh this page and try again; your booking remains unconfirmed.
      </FeedbackMessage>}
      {checkout?.cancelled && (
        <FeedbackMessage tone="info" title="Payment wasn’t completed">
          Your booking is still held while the countdown is active. You can retry the payment here.
        </FeedbackMessage>
      )}
      {payment?.status === "Succeeded" && (
        <FeedbackMessage
          tone={payment.refundStatus === "Failed" ? "error" : payment.refundStatus === "Pending" ? "info" : "success"}
          title={
            payment.refundStatus
              ? `Payment received. ${refundStatusMessage(payment.refundStatus)}`
              : isHotel ? "Your hotel reservation is confirmed." : "Your flight booking is confirmed."
          }
        />
      )}
      {payment?.status === "Refund Required" && (
        <FeedbackMessage tone="info" title="Your booking is not confirmed">
          {payment.refundStatus
            ? refundStatusMessage(payment.refundStatus)
            : "Your payment was received, but the booking could not be confirmed. Check your booking status before trying to pay again."}
        </FeedbackMessage>
      )}
      {verifying && <Spinner label="Waiting for payment verification…" />}
      {checkout?.timedOut && (
        <FeedbackMessage tone="info" title="We’re checking your payment">
          It’s taking longer than usual to confirm the result. Check the status before trying to pay again to avoid a duplicate charge.
        </FeedbackMessage>
      )}
      {(payment?.status === "Cancelled" ||
        (expired &&
          !verifying &&
          (payment?.status === "Pending" || payment?.status === "Failed"))) && (
        <FeedbackMessage tone="info" title={payment.status === "Cancelled" ? "Payment was cancelled" : "Your booking hold has expired"}>
          {payment.status === "Cancelled"
            ? "This payment attempt was cancelled. Check whether your booking hold is still active before starting another payment."
            : `Your ${isHotel ? "room" : "seat"} is no longer reserved. Return to search to check availability and make a new booking.`}
        </FeedbackMessage>
      )}
      {payment?.status === "Failed" && !failure && !expired && (
        <FeedbackMessage tone="error" title="Payment wasn’t completed">
          Try another card while your booking hold is active. If your bank shows a charge, check the payment status before retrying.
        </FeedbackMessage>
      )}
      {payment?.status === "Failed" &&
        !expired &&
        !verifying &&
        !checkout?.secret && (
          <Button onClick={retry} isLoading={retrying}>
            Retry payment
          </Button>
        )}
      {failure && (
        <div className="flex flex-wrap items-center gap-4">
          {!payment && <Button variant="outline" onClick={() => { setFailure(""); setAttempt((value) => value + 1); }}>Try again</Button>}
          <Link href={policyPath} className="text-sm font-medium underline">Review provider policies</Link>
        </div>
      )}
      {payment && !verifying && (checkout?.timedOut || payment.status === "Cancelled" || payment.status === "Refund Required") &&
          <Button variant="outline" isLoading={checkingStatus} disabled={retrying} onClick={checkPaymentStatus}>Check payment status</Button>}
      {isHotel && (
        <p><Link href={reservationPath(bookingId)} className="font-medium text-blue-700 underline dark:text-blue-400">
          {payment?.status === "Succeeded" && !payment.refundStatus ? "View your reservation" : "Back to reservation details"}
        </Link></p>
      )}
      {!isHotel && payment?.status === "Succeeded" && !payment.refundStatus && (
        <p><Link href={`/flight-bookings/${encodeURIComponent(bookingId)}`} className="font-medium text-brand underline">View your flight booking</Link></p>
      )}
    </div>
  );
}
function CardForm({ onResult, deadline }: { onResult: (error?: string, definitiveDecline?: boolean) => void; deadline: string }) {
  const stripe = useStripe();
  const elements = useElements();
  const [sending, setSending] = useState(false);
  const [validation, setValidation] = useState("");
  const sendingLock = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements || sendingLock.current || Date.parse(deadline) <= Date.now()) return;
    sendingLock.current = true;
    setSending(true);
    setValidation("");
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: { return_url: window.location.href },
      });
      if (result.error?.type === "validation_error")
        setValidation(cardPaymentMessage(result.error));
      else if (result.error)
        onResult(cardPaymentMessage(result.error), result.error.type === "card_error");
      else if (result.paymentIntent?.status === "requires_payment_method")
        onResult("Your payment wasn't approved. Try another card while your booking hold is active.", true);
      else
        onResult();
    } catch {
      onResult("We couldn’t confirm the payment response. Checking your booking status now; don’t submit another payment while we check.");
    } finally {
      sendingLock.current = false;
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PaymentElement />
      {validation && <FeedbackMessage tone="error" title="Check your card details">{validation}</FeedbackMessage>}
      <Button type="submit" disabled={!stripe || !elements} isLoading={sending}>
        Pay securely
      </Button>
    </form>
  );
}

function openCheckout({
  clientSecret,
  ...payment
}: CheckoutResponse): Checkout {
  rememberPayment(payment.id);
  return {
    payment,
    secret: clientSecret ?? undefined,
    verifying: !clientSecret && payment.status === "Pending",
  };
}

function rememberPayment(id: string | null, verifying = false) {
  const url = new URL(window.location.pathname, window.location.origin);
  if (id) {
    url.searchParams.set("payment", id);
    if (verifying) url.searchParams.set("verify", "1");
  }
  window.history.replaceState(null, "", url);
}
