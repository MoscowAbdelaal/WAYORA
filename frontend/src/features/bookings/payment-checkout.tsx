"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { Spinner } from "../../components/ui/spinner";
import { getPayment, retryPayment, startPayment } from "../../lib/api/payments";
import type {
  PaymentView,
  PaymentCheckout as CheckoutResponse,
} from "../../lib/api/payments";
import { env } from "../../lib/config/env";
import { formatMinorUnits } from "../../lib/utils/flight-format";
import type { ApiError } from "../../types/api";
import type { PolicyBookingType } from "../../types/booking-policies";

const stripeClient = /^pk_test_[a-zA-Z0-9]+$/.test(env.stripePublishableKey)
  ? loadStripe(env.stripePublishableKey)
  : null;

type Checkout = { payment: PaymentView; secret?: string; verifying?: boolean };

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
  const [expired, setExpired] = useState(false);
  const policyPath = `/bookings/${bookingType}/${bookingId}/policies`;

  useEffect(() => {
    const controller = new AbortController();
    async function open() {
      const url = new URL(window.location.href);
      const paymentId = url.searchParams.get("payment");
      const returnedFromStripe = url.searchParams.has("payment_intent");
      if (
        returnedFromStripe ||
        url.searchParams.has("payment_intent_client_secret")
      ) {
        rememberPayment(paymentId);
      }
      try {
        if (paymentId && /^[a-f0-9]{24}$/i.test(paymentId)) {
          const payment = await getPayment(paymentId, controller.signal);
          if (
            payment.bookingId !== bookingId ||
            payment.bookingType !== bookingType
          )
            throw new Error("Payment does not belong to this booking.");
          if (controller.signal.aborted) return;
          if (
            payment.status !== "Pending" ||
            returnedFromStripe ||
            Date.parse(payment.holdExpiresAt) <= Date.now()
          ) {
            setCheckout({ payment, verifying: payment.status === "Pending" });
            return;
          }
        }
        if (!stripeClient)
          throw new Error("Stripe test checkout is unavailable.");
        const payment = await startPayment(
          bookingType,
          bookingId,
          controller.signal,
        );
        if (!controller.signal.aborted) setCheckout(openCheckout(payment));
      } catch (error) {
        if (!controller.signal.aborted) setFailure(message(error));
      }
    }
    void open();
    return () => controller.abort();
  }, [bookingId, bookingType]);

  const payment = checkout?.payment;
  const deadline = payment?.holdExpiresAt;
  const paymentId = payment?.id;
  const verifying = checkout?.verifying;

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setTimeout(
      () => setExpired(true),
      Math.max(0, Date.parse(deadline) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [deadline]);

  useEffect(() => {
    if (!paymentId || !verifying) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const classificationDeadline = Date.now() + 6000;
    async function poll() {
      try {
        const current = await getPayment(paymentId!, controller.signal);
        if (controller.signal.aborted) return;
        const pending =
          current.status === "Pending" ||
          (current.status === "Failed" && Date.now() < classificationDeadline);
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
    };
  }, [paymentId, verifying]);

  async function retry() {
    if (!paymentId || retrying || expired) return;
    setFailure("");
    setRetrying(true);
    try {
      setCheckout(openCheckout(await retryPayment(paymentId)));
    } catch (error) {
      setFailure(message(error));
    } finally {
      setRetrying(false);
    }
  }

  function submitResult(error?: string) {
    if (!payment) return;
    if (error) {
      setFailure(error);
      setCheckout({ payment: { ...payment, status: "Failed" } });
    } else {
      setCheckout({
        payment: { ...payment, status: "Pending" },
        verifying: true,
      });
    }
  }

  return (
    <main className="mx-auto w-full max-w-xl space-y-5 px-4 py-10">
      <h1 className="text-3xl font-bold">
        Pay for your {bookingType === "flight" ? "flight" : "hotel stay"}
      </h1>
      {payment && (
        <p className="font-semibold">
          Total {formatMinorUnits(payment.amount, payment.currency)}
        </p>
      )}
      {!payment && !failure && (
        <Spinner label="Opening Stripe test checkout…" />
      )}
      {failure && (
        <FeedbackMessage tone="error" title="Payment could not be opened">
          {failure}
        </FeedbackMessage>
      )}
      {checkout?.secret && stripeClient && !expired && (
        <Elements
          stripe={stripeClient}
          options={{ clientSecret: checkout.secret }}
        >
          <CardForm onResult={submitResult} />
        </Elements>
      )}
      {payment?.status === "Succeeded" && (
        <FeedbackMessage
          tone="success"
          title={
            payment.refundStatus
              ? `Payment verified. Refund status ${payment.refundStatus}.`
              : "Payment verified. Your booking is confirmed."
          }
        />
      )}
      {payment?.status === "Refund Required" && (
        <FeedbackMessage tone="error" title="Booking confirmation needs attention">
          Your hold could not be confirmed. Refund status {payment.refundStatus ?? "Pending"}.
        </FeedbackMessage>
      )}
      {verifying && <Spinner label="Waiting for payment verification…" />}
      {(payment?.status === "Cancelled" ||
        (expired &&
          !verifying &&
          (payment?.status === "Pending" || payment?.status === "Failed"))) && (
        <FeedbackMessage tone="info" title="This payment hold has closed">
          Start again from the booking policy review while the booking is still available.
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
        <Link href={policyPath} className="text-sm font-medium underline">
          Review provider policies
        </Link>
      )}
    </main>
  );
}

function CardForm({ onResult }: { onResult: (error?: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [sending, setSending] = useState(false);
  const [validation, setValidation] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!stripe || !elements || sending) return;
    setSending(true);
    setValidation("");
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: { return_url: window.location.href },
      });
      if (result.error?.type === "validation_error")
        setValidation(result.error.message ?? "Check your card details.");
      else
        onResult(
          result.error
            ? (result.error.message ?? "Your payment attempt failed.")
            : undefined,
        );
    } catch {
      onResult(
        "Stripe could not complete this attempt. You can retry during the hold.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <PaymentElement />
      {validation && <FeedbackMessage tone="error" title="Check your card details">{validation}</FeedbackMessage>}
      <Button type="submit" disabled={!stripe || !elements} isLoading={sending}>
        Pay with test card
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

function rememberPayment(id: string | null) {
  const url = new URL(window.location.pathname, window.location.origin);
  if (id) url.searchParams.set("payment", id);
  window.history.replaceState(null, "", url);
}

function message(error: unknown): string {
  const text = (error as Partial<ApiError> | null)?.message;
  return (
    (Array.isArray(text) ? text.join(" ") : text) ||
    "Could not open payment. Try again."
  );
}
