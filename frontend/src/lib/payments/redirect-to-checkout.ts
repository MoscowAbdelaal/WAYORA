export function redirectToCheckout(url: string): void {
  const destination = new URL(url);
  if (destination.protocol !== "https:" || destination.hostname !== "checkout.stripe.com") {
    throw new Error("Stripe returned an invalid checkout destination.");
  }
  window.location.assign(destination.toString());
}
