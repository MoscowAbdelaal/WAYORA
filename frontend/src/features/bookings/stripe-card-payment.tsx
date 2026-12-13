"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { FeedbackMessage } from "../../components/ui/feedback-message";
import { env } from "../../lib/config/env";
import { cardPaymentMessage } from "../../lib/payments/payment-messages";

let stripeClientPromise: ReturnType<typeof loadStripe> | null = null;

function getStripeClient() {
  if (!/^pk_test_[a-zA-Z0-9]+$/.test(env.stripePublishableKey)) return null;
  stripeClientPromise ??= loadStripe(env.stripePublishableKey);
  return stripeClientPromise;
}

export function StripeCardPayment({
  clientSecret,
  returnUrl,
  onResult,
  submitLabel = "Pay securely",
  deadline,
  declineMessage = "Your payment wasn't approved. Try another card.",
}: {
  clientSecret: string;
  returnUrl: string;
  onResult: (error?: string, definitiveDecline?: boolean) => void;
  submitLabel?: string;
  deadline?: string;
  declineMessage?: string;
}) {
  const stripe = getStripeClient();
  if (!stripe) {
    return (
      <FeedbackMessage tone="error" title="Secure card entry is unavailable">
        We couldn&apos;t load secure payment fields. Refresh and try again; your booking remains unchanged.
      </FeedbackMessage>
    );
  }
  return (
    <Elements
      key={clientSecret}
      stripe={stripe}
      options={{ clientSecret, appearance: { theme: "stripe" } }}
    >
      <StripeCardForm
        returnUrl={returnUrl}
        onResult={onResult}
        submitLabel={submitLabel}
        deadline={deadline}
        declineMessage={declineMessage}
      />
    </Elements>
  );
}

function StripeCardForm({
  returnUrl,
  onResult,
  submitLabel,
  deadline,
  declineMessage,
}: {
  returnUrl: string;
  onResult: (error?: string, definitiveDecline?: boolean) => void;
  submitLabel: string;
  deadline?: string;
  declineMessage: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [sending, setSending] = useState(false);
  const [validation, setValidation] = useState("");
  const sendingLock = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (
      !stripe ||
      !elements ||
      sendingLock.current ||
      (deadline && Date.parse(deadline) <= Date.now())
    ) return;
    sendingLock.current = true;
    setSending(true);
    setValidation("");
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: { return_url: returnUrl },
      });
      if (result.error?.type === "validation_error")
        setValidation(cardPaymentMessage(result.error));
      else if (result.error)
        onResult(cardPaymentMessage(result.error), result.error.type === "card_error");
      else if (result.paymentIntent?.status === "requires_payment_method")
        onResult(declineMessage, true);
      else
        onResult();
    } catch {
      onResult("We couldn’t confirm the payment response. Check its status before trying again.");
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
        {submitLabel}
      </Button>
    </form>
  );
}
